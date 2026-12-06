/**
 * A bot hears from its work — see `.fork/customizations.yaml#fork-bot-work-reports`: a queued
 * notice in its conversation when a top-level `bot-work:<bot>` thread settles a turn or waits on
 * someone. A turn the owner watched still reaches it, but tells it to stay quiet; one its own wake
 * started waits out a quiet spell first.
 */
import {
  CommandId,
  type ForkNextStepsOffer,
  type ForkWorkRequestKind,
  MessageId,
  type OrchestrationV2AppThread,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2Notification,
  type OrchestrationV2Run,
  type OrchestrationV2RuntimeRequest,
  type OrchestrationV2ThreadShell,
  ThreadId,
  isListedThreadLineage,
  isOrchestrationV2WorkActive,
} from "@t3tools/contracts";
import {
  FORK_BOT_WORK_NOTE_PREFIX,
  FORK_BOT_WORK_REPORT_PREFIX,
  FORK_BOT_WORK_REPORT_PREFIXES,
  FORK_BOT_WORK_SEEN_NOTE_PREFIX,
  FORK_BOT_WORK_SEEN_PREFIX,
  forkBotWorkOwner,
  isForkBotThread,
} from "@t3tools/shared/forkBotTags";
import { forkNextStepsFromToolItem } from "@t3tools/shared/forkNextSteps";
import {
  backgroundWorkHoldsCompletion,
  isPullRequestWatchTask,
  turnItemUpdateCanEndBackgroundWork,
} from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import { forkParked } from "../serverActivation.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import { ACTIVE_RUN_STATUSES } from "./ThreadManagementService.ts";

/** How long after a turn the owner started a client still on the thread has to record a visit.
    An open thread records one on every update, at least every 10 seconds while it streams
    (client-runtime threadVisits). */
export const FORK_BOT_OWNER_WATCH_GRACE = "30 seconds";

/** How long a turn the thread's own work started (a PR check, a review finishing) stays quiet
    before it reports: longer than a CI run, so a fix-and-recheck loop reports once, at its end. */
const FORK_BOT_WAKE_QUIET = "20 minutes";

/** Whether a notice is the thread's own work checking in. A question it must answer or ask
    about, and T3 Code's own notices (a restart resuming the turn), are news instead. */
function isOwnWorkWake(source: OrchestrationV2Notification["source"]): boolean {
  switch (source.kind) {
    case "monitor":
    case "subagent":
    case "command":
    case "background_task":
      return true;
    case "delegated_task":
    case "system":
      return false;
    default: {
      const unhandled: never = source;
      return unhandled;
    }
  }
}

/** How long after the server starts it sends the reports a restart lost, so the event stream is
    already heard and startup is not slowed. */
const FORK_BOT_RESEND_DELAY = "15 seconds";
/** How recently a thread's latest turn must have finished for that pass to send its report. */
const FORK_BOT_RESEND_WINDOW = "24 hours";
/** The most reports that pass sends: those of the turns that finished last. Turns that already have
    their notice take none of it. */
export const FORK_BOT_RESEND_LIMIT = 20;

/** A settled turn's key in its notice's message and command ids. */
const settledKey = (threadId: ThreadId, run: OrchestrationV2Run) =>
  `${threadId}:${run.id}:${run.status}`;

/** The turns the restart pass considers: the latest turn of each bot work thread (`works`, each
    with the bot it works for) when it completed or failed at or after `after` and its bot is
    live; oldest first. */
export function latestSettledTurns(
  works: ReadonlyArray<{
    readonly shell: Pick<
      OrchestrationV2ThreadShell,
      "id" | "status" | "latestRunId" | "latestRunCompletedAt"
    >;
    readonly botId: ThreadId;
  }>,
  liveBots: ReadonlySet<ThreadId>,
  after: DateTime.Utc,
) {
  return works
    .flatMap(({ shell, botId }) => {
      const finishedAt = shell.latestRunCompletedAt;
      return liveBots.has(botId) &&
        shell.latestRunId !== null &&
        (shell.status === "completed" || shell.status === "failed") &&
        finishedAt != null &&
        DateTime.isGreaterThanOrEqualTo(finishedAt, after)
        ? [{ threadId: shell.id, botId, runId: shell.latestRunId, finishedAt }]
        : [];
    })
    .toSorted((left, right) => DateTime.Order(left.finishedAt, right.finishedAt));
}

/** Who started a turn: T3 Code compacting an idle thread, the owner, the thread's own work (a
    PR watch, a review or command it started finishing), or anyone else (the bot, an agent, a
    restart). `endsWatch`: the wake says a watched PR merged or closed. */
export function forkBotTurnStart(
  message: Pick<
    OrchestrationV2ConversationMessage,
    "createdBy" | "idleCompaction" | "notification" | "delegatedCompletion"
  >,
): { readonly by: "compaction" | "owner" | "wake" | "other"; readonly endsWatch: boolean } {
  const endsWatch = Orchestrator.monitorPullRequestStamps(message.notification?.source).some(
    (stamp) => stamp.watchEnded === true,
  );
  if (message.idleCompaction !== undefined) return { by: "compaction", endsWatch };
  if (message.createdBy === "user") return { by: "owner", endsWatch };
  const wake =
    message.delegatedCompletion !== undefined ||
    (message.notification !== undefined && isOwnWorkWake(message.notification.source));
  return { by: wake ? "wake" : "other", endsWatch };
}

/** How long a settled turn's report waits: the owner's grace, a quiet spell for the thread's
    own check-in, or nothing for a failure, a merged or closed PR, or anyone else's turn. */
function settledReportWait(
  start: ReturnType<typeof forkBotTurnStart>,
  run: OrchestrationV2Run,
): Duration.Input | null {
  if (start.by === "owner") return FORK_BOT_OWNER_WATCH_GRACE;
  if (start.by === "wake" && !start.endsWatch && run.status === "completed") {
    return FORK_BOT_WAKE_QUIET;
  }
  return null;
}

/** Requests that wait on a person, and what each waits on: a bot can answer a question, never an
    approval. A kind left out never reports. */
const WAITING_REQUEST_KINDS: Partial<
  Record<OrchestrationV2RuntimeRequest["kind"], ForkWorkRequestKind>
> = {
  user_input: "question",
  command: "approval",
  "file-read": "approval",
  "file-change": "approval",
  "mcp-elicitation": "approval",
  permission: "approval",
};

/** The bot `thread` works for, when it is a top-level thread of a bot's work. */
export function forkBotWorkOwnerId(
  thread: Pick<OrchestrationV2AppThread, "tags" | "lineage">,
): ThreadId | null {
  // A subagent or side chat inherits its parent's tags; its parent reports for it.
  if (!isListedThreadLineage(thread.lineage)) return null;
  const owner = forkBotWorkOwner(thread.tags);
  return owner === null ? null : ThreadId.make(owner);
}

type Report =
  | { readonly kind: "settled"; readonly run: OrchestrationV2Run }
  /** A turn the owner watched settle: the bot updates its files and says nothing. */
  | { readonly kind: "watched"; readonly run: OrchestrationV2Run }
  | {
      readonly kind: "request";
      readonly request: OrchestrationV2RuntimeRequest;
      readonly waits: ForkWorkRequestKind;
    };

interface Notice {
  /** The message id's prefix: whether it sends the bot to all of its work is in it. */
  readonly prefix: string;
  /** The command id's, one per kind of report, so a replayed event never sends twice. */
  readonly command: string;
  /** Queued notices that already send the bot to all of its work, so this one adds nothing. */
  readonly coveredBy: ReadonlyArray<string>;
  readonly text: string;
  readonly summary: string;
  readonly outcome: "failed" | "updated";
  readonly request?: {
    readonly id: OrchestrationV2RuntimeRequest["id"];
    readonly kind: ForkWorkRequestKind;
  };
}

/** A thread's latest offer of next steps (fork-next-steps): "fresh" when the reported turn made it,
    "open" while only the thread's own work has started turns since, "closed" once another agent
    has. Only the report of that turn takes the buttons down in the project chat. */
interface LatestOffer {
  readonly offer: ForkNextStepsOffer;
  readonly state: "fresh" | "open" | "closed";
}

/** How many turns back an offer is looked for. */
const LATEST_OFFER_RUNS = 10;

/** What a notice says of the thread's offer, which the owner sees as buttons under the reply. */
function offerLine(latest: LatestOffer | null): string {
  if (latest === null || latest.state === "closed") return "";
  const labels = latest.offer.steps.map((step) => `"${step.label}"`).join(", ");
  /* oxlint-disable t3code/no-untranslated-copy -- read by the bot's agent, never shown as UI copy */
  return latest.state === "fresh"
    ? `\n\nIt offered your owner next steps, shown as buttons under your reply: ${labels}. A click goes straight to the thread. Say in a line what it finished, with its link, and do not repeat or pick a step.`
    : `\n\nThe next steps it offered earlier are still open to your owner as buttons: ${labels}.`;
  /* oxlint-enable t3code/no-untranslated-copy */
}

/** How much of a settled turn's last reply a notice carries, so most reports need no thread read. */
export const FORK_BOT_REPORT_REPLY_CHARS = 1_500;
/** A bot with a run in one of these is busy: a notice written now waits behind that turn. */
const BUSY_RUN_STATUSES: ReadonlyArray<OrchestrationV2Run["status"]> = [
  ...ACTIVE_RUN_STATUSES,
  "queued",
];

/** A run that ended so: it never reports, so it speaks for none of its thread's earlier turns. */
const STOPPED_RUN_STATUSES: ReadonlyArray<OrchestrationV2Run["status"]> = [
  "cancelled",
  "interrupted",
  "rolled_back",
];

/** Events after which a held report's thread may have no work left: its background work ended or
    was cancelled, or the newer turn it waited on stopped. */
function mayEndHold(event: OrchestrationV2DomainEvent): boolean {
  switch (event.type) {
    case "run.updated":
      return STOPPED_RUN_STATUSES.includes(event.payload.status);
    case "turn-item.updated":
      return turnItemUpdateCanEndBackgroundWork(event.payload);
    case "subagent.updated":
      return !isOrchestrationV2WorkActive(event.payload.status);
    case "provider-thread.updated":
    case "run.background-work-cancelled":
      return true;
    default:
      return false;
  }
}

const FROM_T3 = "This notice comes from T3 Code, not from your owner.";
const CHECK_OTHERS = "Your other threads may have changed too";

/** The files that may settle a thread's question. */
const SETTLES = "PLAN.md, CREW.md or MEMORY.md";

/** Each of a bot's threads reports for itself; only a notice that waits behind a turn (`sweeps`,
    the bot was busy) stands for later reports, so only that one sends it to the rest of its work,
    and its message id says so. */
function noticeWords(sweeps: boolean): { readonly handle: string; readonly quiet: string } {
  const others = sweeps
    ? ` ${CHECK_OTHERS}: this notice waited behind another turn, and reports that came meanwhile were left out of it, so check the threads that may have moved.`
    : "";
  return {
    handle: `${FROM_T3} Handle it as your rules say: update STATE.md only if something in it changed, then report only what needs your owner, or reply with exactly "Nothing to report."${others}`,
    quiet: `${FROM_T3} They have already seen it, so do not report it. Update STATE.md only if something in it changed, then reply with exactly "Nothing to report."${sweeps ? ` unless another thread has something your owner has not seen.${others}` : ""}`,
  };
}

/** The first `chars` UTF-16 units, one fewer when the cut would split a surrogate pair. */
function cutText(text: string, chars: number): string {
  const last = text.charCodeAt(chars - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? chars - 1 : chars);
}

function replyBlock(work: OrchestrationV2AppThread, reply: string | null): string {
  const read = `t3_thread_read, threadId ${work.id}, limit 3`;
  // oxlint-disable-next-line t3code/no-untranslated-copy -- read by the bot's agent, never shown as UI copy
  if (reply === null) return `It left no reply. Read its latest messages with ${read}.`;
  const cut = reply.length > FORK_BOT_REPORT_REPLY_CHARS;
  const quoted = (cut ? cutText(reply, FORK_BOT_REPORT_REPLY_CHARS) : reply)
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  // oxlint-disable-next-line t3code/no-untranslated-copy -- read by the bot's agent, never shown as UI copy
  return `Its last reply${cut ? `, cut after ${FORK_BOT_REPORT_REPLY_CHARS} characters` : ""}:\n\n${quoted}\n\nRead its latest messages with ${read} only if that does not tell you what happened.`;
}

function notice(
  work: OrchestrationV2AppThread,
  report: Report,
  sweeps: boolean,
  reply: string | null,
  latest: LatestOffer | null,
): Notice {
  const named = `your thread "${work.title}" (${work.id})`;
  const words = noticeWords(sweeps);
  const loud = sweeps ? FORK_BOT_WORK_REPORT_PREFIX : FORK_BOT_WORK_NOTE_PREFIX;
  switch (report.kind) {
    case "settled": {
      const failed = report.run.status === "failed";
      return {
        prefix: loud,
        command: FORK_BOT_WORK_REPORT_PREFIX,
        // A failure, or an offer made or closed, is never left to a notice about other work.
        coveredBy:
          failed || (latest !== null && latest.state !== "open")
            ? []
            : [FORK_BOT_WORK_REPORT_PREFIX],
        text: `Work report: ${named} ${failed ? "failed its latest turn" : "finished a turn"}. ${replyBlock(work, reply)}${offerLine(latest)}\n\n${words.handle}`,
        summary: `${work.title} ${failed ? "failed" : "finished"}`,
        outcome: failed ? "failed" : "updated",
      };
    }
    case "watched": {
      const failed = report.run.status === "failed";
      return {
        prefix: sweeps ? FORK_BOT_WORK_SEEN_PREFIX : FORK_BOT_WORK_SEEN_NOTE_PREFIX,
        command: FORK_BOT_WORK_SEEN_PREFIX,
        // A queued quiet notice tells the bot to say nothing, so it never covers a real report.
        coveredBy:
          latest?.state === "fresh" ? [] : [FORK_BOT_WORK_REPORT_PREFIX, FORK_BOT_WORK_SEEN_PREFIX],
        text: `Work report: your owner just watched ${named} ${failed ? "fail" : "finish"} a turn they started. ${replyBlock(work, reply)}\n\n${words.quiet}`,
        summary: `${work.title} ${failed ? "failed" : "finished"} while you watched`,
        outcome: failed ? "failed" : "updated",
      };
    }
    case "request": {
      const question = report.waits === "question";
      return {
        prefix: loud,
        command: FORK_BOT_WORK_REPORT_PREFIX,
        // Someone is waiting: always said outright, never left to a notice about other work.
        coveredBy: [],
        text: question
          ? `Work report: ${named} asked a question and is waiting for an answer. Read it with t3_pending_request action read, threadId ${work.id}, requestId ${report.request.id}. Answer it with action respond only when ${SETTLES} already settle it; otherwise tell your owner what it asks. If it is no longer pending, it was answered.\n\n${words.handle}`
          : `Work report: ${named} is waiting for your owner to approve an action. You cannot approve it: tell your owner what it wants to do.\n\n${words.handle}`,
        summary: `${work.title} ${question ? "has a question" : "needs an approval"}`,
        outcome: "updated",
        request: { id: report.request.id, kind: report.waits },
      };
    }
  }
}

export class ForkBotWorkReports extends Context.Service<
  ForkBotWorkReports,
  {
    readonly start: () => Effect.Effect<void, never, Scope.Scope>;
    readonly handle: (event: OrchestrationV2DomainEvent) => Effect.Effect<void>;
    /** Sends what a restart lost: each recent latest turn of a bot's work with no notice yet.
        Returns how many turns qualified, already had a notice, and were sent or scheduled. */
    readonly resendMissed: () => Effect.Effect<
      { readonly qualified: number; readonly alreadyReported: number; readonly resent: number },
      ProjectionStore.ProjectionStoreV2Error
    >;
  }
>()("t3/orchestration-v2/forkBotWorkReports") {}

const make = Effect.gen(function* () {
  const engine = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  // Owner graces and quiet spells wait off the event stream, for as long as the server runs.
  const waitScope = yield* Effect.scope;
  // Waiting fibers and the stream report at once; one at a time, each sees the others' notices.
  const reportLock = yield* Semaphore.make(1);

  const logFailure = (threadId: ThreadId) => (cause: unknown) =>
    Effect.logWarning("fork-bot-work-report.failed", { threadId, cause });

  /** Who started `run` (forkBotTurnStart); a run whose message is gone counts as anyone's. */
  const turnStart = Effect.fnUntraced(function* (threadId: ThreadId, run: OrchestrationV2Run) {
    const { messages } = yield* projections.getThreadRecords(threadId, ["messages"], {
      messageIds: [run.userMessageId],
    });
    const message = messages[0];
    return message === undefined
      ? ({ by: "other", endsWatch: false } as const)
      : forkBotTurnStart(message);
  });

  /** The text of `run`'s last assistant reply, or null when it left none. */
  const lastReply = Effect.fnUntraced(function* (threadId: ThreadId, run: OrchestrationV2Run) {
    const { messages } = yield* projections.getThreadRecords(threadId, ["messages"], {
      messageRunIds: [run.id],
      messageRoles: ["assistant"],
    });
    const text = messages
      .filter((message) => message.text.trim() !== "")
      .toSorted((left, right) => DateTime.Order(left.createdAt, right.createdAt))
      .at(-1)
      ?.text.trim();
    return text ?? null;
  });

  /** The next steps `run` offered last, or null when it offered none. */
  const offerOf = Effect.fnUntraced(function* (threadId: ThreadId, run: OrchestrationV2Run) {
    const { turnItems } = yield* projections.getThreadRecords(threadId, ["turnItems"], {
      turnItemRunIds: [run.id],
      turnItemTypes: ["dynamic_tool"],
      forkInlineWorkOnly: true,
    });
    const latest = turnItems
      .flatMap((item) => {
        const steps = item.type === "dynamic_tool" ? forkNextStepsFromToolItem(item) : null;
        return steps === null ? [] : [{ item, steps }];
      })
      .toSorted((left, right) => left.item.ordinal - right.item.ordinal)
      .at(-1);
    if (latest === undefined) return null;
    const { item, steps } = latest;
    return {
      id: item.id,
      offeredAt: DateTime.formatIso(item.completedAt ?? item.updatedAt),
      steps,
    } satisfies ForkNextStepsOffer;
  });

  /** The thread's latest offer as `run` ends, or null once its owner has written since: clients
      take an offer down on their own then (isForkThreadOfferOpen). */
  const latestOffer = Effect.fnUntraced(function* (threadId: ThreadId, run: OrchestrationV2Run) {
    const { runs } = yield* projections.getThreadRecords(threadId, ["runs"], {
      latestRunLimit: LATEST_OFFER_RUNS,
    });
    const back = runs
      .filter((candidate) => candidate.ordinal <= run.ordinal)
      .toSorted((left, right) => right.ordinal - left.ordinal);
    let closed = false;
    for (const candidate of back) {
      const offer = yield* offerOf(threadId, candidate);
      if (offer !== null) {
        const state = candidate.id === run.id ? "fresh" : closed ? "closed" : "open";
        return { offer, state } satisfies LatestOffer;
      }
      const { by } = yield* turnStart(threadId, candidate);
      if (by === "owner") return null;
      if (by === "other") closed = true;
    }
    return null;
  });

  /** A settled report waiting, one per thread, while that thread is not done: a newer turn or its
      own background work (a review it started, say) is still going. The turn that ends it reports
      instead, or the hold is let go once the work ends. Held in memory: a restart drops it. */
  const held = new Map<
    ThreadId,
    {
      readonly botId: ThreadId;
      readonly key: string;
      readonly value: Extract<Report, { readonly run: OrchestrationV2Run }>;
    }
  >();

  /** What the thread's newest turn after `run` means for its report: "reported" when it settled
      and reported, "pending" while it is still to run or settle, null when there is none (or it
      stopped, or compacted an idle thread, and so reports nothing). */
  const newerTurn = Effect.fnUntraced(function* (threadId: ThreadId, run: OrchestrationV2Run) {
    const { runs } = yield* projections.getThreadRecords(threadId, ["runs"], {
      latestRunLimit: 1,
    });
    const latest = runs.find((candidate) => candidate.ordinal > run.ordinal);
    if (latest === undefined || STOPPED_RUN_STATUSES.includes(latest.status)) return null;
    if ((yield* turnStart(threadId, latest)).by === "compaction") return null;
    return latest.status === "completed" || latest.status === "failed"
      ? ("reported" as const)
      : ("pending" as const);
  });

  /** Whether the thread's own background work holds its turn open, PR watches aside: a watch on
      a ready PR only waits on the owner's merge. */
  const stillWorking = Effect.fnUntraced(function* (threadId: ThreadId) {
    const shell = yield* projections.getThreadShell(threadId);
    return backgroundWorkHoldsCompletion(
      (shell?.pendingBackgroundTasks ?? []).filter((task) => !isPullRequestWatchTask(task)),
    );
  });

  /** Whether the bot already has a notice for a settled turn's `key`, under any of its prefixes. */
  const noticed = Effect.fnUntraced(function* (botId: ThreadId, key: string) {
    const { messages } = yield* projections.getThreadRecords(botId, ["messages"], {
      messageIds: FORK_BOT_WORK_REPORT_PREFIXES.map((prefix) => MessageId.make(`${prefix}${key}`)),
    });
    return messages.length > 0;
  });

  /** Whether a client had the thread open at or after `since`. */
  const ownerWasThere = Effect.fnUntraced(function* (threadId: ThreadId, since: DateTime.Utc) {
    const { lastVisitedAt } = yield* projections.getThread(threadId);
    return lastVisitedAt !== null && DateTime.isGreaterThanOrEqualTo(lastVisitedAt, since);
  });

  const report = Effect.fnUntraced(function* (
    work: OrchestrationV2AppThread,
    botId: ThreadId,
    key: string,
    value: Report,
  ) {
    const bot = yield* projections.getThreadRecords(botId, ["runs"], {
      runStatuses: BUSY_RUN_STATUSES,
    });
    if (
      !isForkBotThread(bot.thread.tags) ||
      bot.thread.archivedAt !== null ||
      bot.thread.deletedAt !== null
    ) {
      return;
    }
    // One report per finished stretch of work: a failure always, a settled turn once the thread
    // has nothing newer and nothing of its own still running.
    if (value.kind !== "request") {
      // An older turn's report, late from its grace, never takes a newer turn's hold: that turn
      // speaks for the thread, and only a failure still says so.
      const hold = held.get(work.id);
      if (hold !== undefined && hold.value.run.ordinal > value.run.ordinal) {
        if (value.run.status !== "failed") return;
      } else {
        held.delete(work.id);
      }
      if (value.run.status !== "failed") {
        const newer = yield* newerTurn(work.id, value.run);
        if (newer === "reported") return;
        if (newer === "pending" || (yield* stillWorking(work.id))) {
          held.set(work.id, { botId, key, value });
          return;
        }
      }
    }
    // One notice per turn, whoever judged it first. An owner's turn has two (watched or not, under
    // different command ids), and the restart pass and the live handler can decide differently.
    if (value.kind !== "request" && (yield* noticed(botId, key))) return;
    const sweeps = bot.runs.length > 0;
    const latest = value.kind === "request" ? null : yield* latestOffer(work.id, value.run);
    // What covers a notice never depends on the reply, so a covered one reads none.
    const { coveredBy } = notice(work, value, sweeps, null, latest);
    if (
      bot.runs.some(
        (run) =>
          run.status === "queued" &&
          coveredBy.some((prefix) => run.userMessageId.startsWith(prefix)),
      )
    ) {
      return;
    }
    const next = notice(
      work,
      value,
      sweeps,
      value.kind === "request" ? null : yield* lastReply(work.id, value.run),
      latest,
    );
    yield* engine.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make(`server:${next.command.slice("message:".length)}${key}`),
      threadId: botId,
      messageId: MessageId.make(`${next.prefix}${key}`),
      text: next.text,
      notification: {
        source: {
          kind: "system",
          forkWorkReport: {
            threadId: work.id,
            ...(next.request === undefined ? {} : { request: next.request }),
            ...(latest === null || latest.state === "closed" ? {} : { nextSteps: latest.offer }),
          },
        },
        outcome: next.outcome,
        summary: next.summary,
        detail: next.text,
      },
      attachments: [],
      dispatchMode: { type: "queue_after_active" },
      createdBy: "agent",
      creationSource: "server",
    });
  }, reportLock.withPermits(1));

  /** Waits `wait` off the event stream, then sends what `decide` makes of it, if anything: the
      owner's grace (what they saw) or a wake's quiet spell (report sees what came since). */
  const afterWait = (
    wait: Duration.Input,
    work: OrchestrationV2AppThread,
    botId: ThreadId,
    key: string,
    decide: Effect.Effect<Report | null, ProjectionStore.ProjectionStoreV2Error>,
  ) =>
    Effect.sleep(wait).pipe(
      Effect.andThen(decide),
      Effect.flatMap((value) => (value === null ? Effect.void : report(work, botId, key, value))),
      Effect.catchCause(logFailure(work.id)),
      Effect.forkIn(waitScope),
      Effect.asVoid,
    );

  /** A settled turn's report, unless an idle compaction started it (false): at once, or once its
      wait (settledReportWait) is up, less the `waited` milliseconds already gone since it
      finished at `since`. */
  const reportSettled = Effect.fnUntraced(function* (
    work: OrchestrationV2AppThread,
    botId: ThreadId,
    run: OrchestrationV2Run,
    since: DateTime.Utc,
    waited = 0,
  ) {
    const start = yield* turnStart(work.id, run);
    if (start.by === "compaction") return false;
    const key = settledKey(work.id, run);
    const wait = settledReportWait(start, run);
    // An offer waits on the owner, so it skips a wake's quiet spell.
    if (wait === null || (start.by === "wake" && (yield* offerOf(work.id, run)) !== null)) {
      yield* report(work, botId, key, { kind: "settled", run });
      return true;
    }
    // After a quiet spell, a newer turn that settled meanwhile speaks for this one.
    const decide =
      start.by === "owner"
        ? ownerWasThere(work.id, since).pipe(
            Effect.map((seen) => ({ kind: seen ? "watched" : "settled", run }) as const),
          )
        : Effect.succeed({ kind: "settled", run } as const);
    const left = Duration.toMillis(wait) - waited;
    if (left <= 0) yield* report(work, botId, key, yield* decide);
    else yield* afterWait(Duration.millis(left), work, botId, key, decide);
    return true;
  });

  // Runs for every domain event; most return before reading anything.
  const handle: ForkBotWorkReports["Service"]["handle"] = Effect.fnUntraced(
    function* (event) {
      const hold = held.get(event.threadId);
      if (hold !== undefined && mayEndHold(event)) {
        held.delete(event.threadId);
        yield* report(
          yield* projections.getThread(event.threadId),
          hold.botId,
          hold.key,
          hold.value,
        );
      }
      if (event.type === "run.updated") {
        const run = event.payload;
        if (run.status !== "completed" && run.status !== "failed") return;
        const work = yield* projections.getThread(event.threadId);
        const botId = forkBotWorkOwnerId(work);
        if (botId === null) return;
        yield* reportSettled(work, botId, run, run.completedAt ?? event.occurredAt);
        return;
      }
      if (event.type === "runtime-request.updated") {
        const request = event.payload;
        const waits = WAITING_REQUEST_KINDS[request.kind];
        if (request.status !== "pending" || waits === undefined) return;
        const work = yield* projections.getThread(event.threadId);
        const botId = forkBotWorkOwnerId(work);
        if (botId === null) return;
        const run =
          event.runId === undefined
            ? undefined
            : (yield* projections.getThreadRecords(work.id, ["runs"], { runIds: [event.runId] }))
                .runs[0];
        const by = run === undefined ? "other" : (yield* turnStart(work.id, run)).by;
        if (by === "compaction") return;
        const key = `${work.id}:${request.id}`;
        const value: Report = { kind: "request", request, waits };
        if (by !== "owner") return yield* report(work, botId, key, value);
        // The owner answers it there if they saw it ask, and nothing is sent once it is answered.
        yield* afterWait(
          FORK_BOT_OWNER_WATCH_GRACE,
          work,
          botId,
          key,
          Effect.all([
            projections.getRuntimeRequest(work.id, request.id),
            ownerWasThere(work.id, request.createdAt),
          ]).pipe(
            Effect.map(([current, watched]) =>
              current?.status !== "pending" || watched ? null : value,
            ),
          ),
        );
      }
    },
    (effect, event) => effect.pipe(Effect.catchCause(logFailure(event.threadId))),
  );

  /** A turn the pass picked, with its run when its report is still missing: "reported" when the
      bot already has its notice, null when the run is gone or no longer settled. */
  const missingReport = Effect.fnUntraced(function* (
    turn: ReturnType<typeof latestSettledTurns>[number],
  ) {
    const { runs } = yield* projections.getThreadRecords(turn.threadId, ["runs"], {
      runIds: [turn.runId],
    });
    const run = runs[0];
    if (run === undefined || (run.status !== "completed" && run.status !== "failed")) return null;
    return (yield* noticed(turn.botId, settledKey(turn.threadId, run)))
      ? ("reported" as const)
      : { turn, run };
  });

  /** The stream starts at the latest event, and graces, quiet spells and holds live in memory, so
      a turn that settled just before a restart never reported. Holds no state of its own: a
      turn's notice in the bot's conversation says it was sent. */
  const resendMissed = Effect.fn("ForkBotWorkReports.resendMissed")(function* () {
    const now = yield* DateTime.now;
    const after = DateTime.subtractDuration(now, FORK_BOT_RESEND_WINDOW);
    // Every projected run event bumps its thread's updatedAt, so a thread whose turn finished in
    // the window was updated in it: only those shells are built, never the whole active list.
    const recent = (yield* projections.listActiveThreads())
      .filter(
        (thread) =>
          isListedThreadLineage(thread.lineage) &&
          DateTime.isGreaterThanOrEqualTo(thread.updatedAt, after),
      )
      .map((thread) => thread.id);
    const shellsOf = (threadIds: ReadonlyArray<ThreadId>) =>
      threadIds.length === 0
        ? Effect.succeed([])
        : projections
            .getShellSnapshot({ location: "active", threadIds })
            .pipe(Effect.map((snapshot) => snapshot.threads));
    const works = (yield* shellsOf(recent)).flatMap((shell) => {
      const botId = forkBotWorkOwnerId(shell);
      return botId === null ? [] : [{ shell, botId }];
    });
    // A bot whose report was lost may itself have sat untouched, so bots are read by id. Only live
    // ones count toward the cap; report() is still what refuses an archived bot.
    const liveBots = new Set(
      (yield* shellsOf([...new Set(works.map((work) => work.botId))]))
        .filter((shell) => isForkBotThread(shell.tags))
        .map((shell) => shell.id),
    );
    const turns = latestSettledTurns(works, liveBots, after);
    const checked = yield* Effect.forEach(turns, (turn) =>
      missingReport(turn).pipe(
        Effect.catchCause((cause) => logFailure(turn.threadId)(cause).pipe(Effect.as(null))),
      ),
    );
    // The cap counts reports to send, so a turn that already has its notice takes none of it.
    const missing = checked
      .flatMap((entry) => (entry === null || entry === "reported" ? [] : [entry]))
      .slice(-FORK_BOT_RESEND_LIMIT);
    const sent = yield* Effect.forEach(missing, ({ turn, run }) =>
      Effect.gen(function* () {
        const since = run.completedAt ?? turn.finishedAt;
        return yield* reportSettled(
          yield* projections.getThread(turn.threadId),
          turn.botId,
          run,
          since,
          DateTime.toEpochMillis(now) - DateTime.toEpochMillis(since),
        );
      }).pipe(
        Effect.catchCause((cause) => logFailure(turn.threadId)(cause).pipe(Effect.as(false))),
      ),
    );
    return {
      qualified: turns.length,
      alreadyReported: checked.filter((entry) => entry === "reported").length,
      resent: sent.filter(Boolean).length,
    };
  });

  const start: ForkBotWorkReports["Service"]["start"] = Effect.fn("ForkBotWorkReports.start")(
    function* () {
      yield* forkParked(
        Stream.runForEach(engine.streamDomainEvents, handle).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("fork-bot-work-report.stream-failed", { cause }),
          ),
        ),
      );
      yield* forkParked(
        Effect.sleep(FORK_BOT_RESEND_DELAY).pipe(
          Effect.andThen(resendMissed()),
          Effect.flatMap((summary) =>
            Effect.logInfo("fork-bot-work-report.resend-missed", summary),
          ),
          Effect.catchCause((cause) =>
            Effect.logWarning("fork-bot-work-report.resend-failed", { cause }),
          ),
        ),
      );
    },
  );

  return { start, handle, resendMissed } satisfies ForkBotWorkReports["Service"];
});

export const layer = Layer.effect(ForkBotWorkReports, make);
