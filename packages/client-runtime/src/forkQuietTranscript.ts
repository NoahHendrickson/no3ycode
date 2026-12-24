/**
 * What a sprint's or coordinator's transcript leaves out, on the Mac and the iPhone alike — see
 * `.fork/customizations.yaml#fork-quiet-transcript`. Turn items and messages are read here; each
 * client only says which of its entries holds which.
 */
import {
  idleCompactionOf,
  isCompactionCommandMessage,
  type OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { claudeResumeCompactionAge } from "@t3tools/shared/claudeCompaction";
import { isForkBotQuietReply } from "@t3tools/shared/forkBotTags";

import { forkThreadLaunchFromToolItem } from "./forkThreadLaunches.ts";
import {
  type ForkWorkReport,
  forkDelegatedQuestionOf,
  forkWorkReportOf,
  forkWorkReportThreadId,
} from "./forkWorkReports.ts";
import { notificationChildThreadId } from "./state/threadExecution.ts";

/** Whose quiet wakes a transcript hides: a bot's (a sprint) or a coordinator's. */
export type ForkQuietWakeMode = "bot" | "coordinator";

/** One transcript entry, as the quiet wake rules read it. */
export type ForkQuietWakeRead =
  | {
      /** An assistant reply; `finished` when its run completed without failing or stopping. */
      readonly kind: "reply";
      readonly runId: RunId | null;
      readonly messageId: string;
      readonly text: string;
      readonly finished: boolean;
    }
  | {
      /** Any other message; `owner` when the owner wrote it, not an agent or a scheduled task. */
      readonly kind: "prompt";
      readonly runId: RunId | null;
      readonly messageId: string;
      readonly owner: boolean;
    }
  | { readonly kind: "asks-owner"; readonly runId: RunId | null }
  | {
      readonly kind: "started-launch";
      readonly runId: RunId | null;
      readonly threadId: ThreadId | null;
    }
  | {
      /** A thread's work report notice (a question or approval one carries `requestKind`). */
      readonly kind: "work-report";
      readonly runId: RunId | null;
      readonly report: ForkWorkReport;
    }
  | { readonly kind: "delegated-question"; readonly runId: RunId | null }
  | { readonly kind: "delegated-completion"; readonly runId: RunId | null }
  | { readonly kind: "other"; readonly runId: RunId | null };

/** A conversation message as the quiet wake rules read it. */
export function forkQuietReadOfMessage(
  message: {
    readonly id: string;
    readonly role: string;
    readonly text: string;
    readonly runId: RunId | null;
    readonly createdBy?: string | undefined;
    readonly scheduledTaskId?: unknown;
  },
  finished: boolean,
): ForkQuietWakeRead {
  const { id, runId } = message;
  if (message.role === "assistant") {
    return { kind: "reply", runId, messageId: id, text: message.text, finished };
  }
  return {
    kind: "prompt",
    runId,
    messageId: id,
    owner:
      message.role === "user" &&
      (message.createdBy ?? "user") === "user" &&
      message.scheduledTaskId === undefined,
  };
}

/** A turn item other than a message, as the quiet wake rules read it. */
export function forkQuietReadOfItem(item: OrchestrationV2TurnItem): ForkQuietWakeRead {
  const { runId } = item;
  switch (item.type) {
    case "user_input_request":
    case "approval_request":
      return { kind: "asks-owner", runId };
    case "dynamic_tool": {
      const launch = forkThreadLaunchFromToolItem(item);
      return launch?.callStatus === "started"
        ? { kind: "started-launch", runId, threadId: launch.threadId }
        : { kind: "other", runId };
    }
    case "notification":
      break;
    default:
      return { kind: "other", runId };
  }
  if (forkDelegatedQuestionOf(item) !== null) return { kind: "delegated-question", runId };
  if (item.source.kind === "delegated_task" && item.outcome === "completed") {
    return { kind: "delegated-completion", runId };
  }
  // A delegated child's other notices are its own rows, never reports.
  if (notificationChildThreadId(item.source) !== undefined) return { kind: "other", runId };
  const report = forkWorkReportOf({ id: item.id, summary: item.summary, source: item.source });
  return report === null ? { kind: "other", runId } : { kind: "work-report", runId, report };
}

interface QuietWakePolicy {
  /** Only a run a thread's request report or a delegated child's notice started can hide. */
  readonly reportedRunsOnly: boolean;
  /** A delegated child's notice, which is no message entry, starts its run, so the reads before
      the quiet reply ("Worked for") go too. */
  readonly noticeStartsRun: boolean;
  /** A delegated child's question notice survives its hidden run: it draws the owner's card. */
  readonly keepsDelegatedQuestions: boolean;
  /** A thread's work report, which is no message entry, starts the run it wakes, so the reads
      before the quiet reply go too. */
  readonly reportStartsRun: boolean;
}

const QUIET_WAKE_POLICIES: Readonly<Record<ForkQuietWakeMode, QuietWakePolicy>> = {
  // Any quiet run, from its first message or the work report that woke it.
  bot: {
    reportedRunsOnly: false,
    noticeStartsRun: false,
    keepsDelegatedQuestions: false,
    reportStartsRun: true,
  },
  // Only a child's question or completion wake (or a request report) ends on the quiet reply.
  coordinator: {
    reportedRunsOnly: true,
    noticeStartsRun: true,
    keepsDelegatedQuestions: true,
    reportStartsRun: false,
  },
};

const isRequestReport = (read: ForkQuietWakeRead) =>
  read.kind === "work-report" && read.report.requestKind !== null;

export interface ForkThreadReport<Entry> {
  readonly entry: Entry;
  readonly runId: RunId | null;
  readonly report: ForkWorkReport;
  /** The thread the report names; an older server names it only in the key. */
  readonly threadId: ThreadId | null;
  /** The thread, when a launch before the report started it here. */
  readonly launchedThreadId: ThreadId | null;
}

function threadReportsOf<Entry>(
  entries: ReadonlyArray<Entry>,
  reads: ReadonlyArray<ForkQuietWakeRead>,
): ForkThreadReport<Entry>[] {
  const launched = new Set<ThreadId>();
  const found: ForkThreadReport<Entry>[] = [];
  reads.forEach((fact, index) => {
    if (fact.kind === "started-launch" && fact.threadId !== null) launched.add(fact.threadId);
    if (fact.kind !== "work-report") return;
    const { report } = fact;
    const threadId = report.threadId ?? forkWorkReportThreadId(report.key, launched);
    found.push({
      entry: entries[index]!,
      runId: fact.runId,
      report,
      threadId,
      launchedThreadId: threadId !== null && launched.has(threadId) ? threadId : null,
    });
  });
  return found;
}

/** Each work report in the entries, with the thread it names and whether a launch here started
    that thread (a launch comes before its reports). */
export function forkThreadReports<Entry>(
  entries: ReadonlyArray<Entry>,
  read: (entry: Entry) => ForkQuietWakeRead,
): ForkThreadReport<Entry>[] {
  return threadReportsOf(entries, entries.map(read));
}

export interface ForkQuietWakes<Entry> {
  /** Runs the owner never touched that finished on the quiet reply. */
  readonly quietRunIds: ReadonlySet<RunId>;
  /** The entries those runs leave out. */
  readonly hidden: ReadonlySet<Entry>;
}

const NO_WAKES: ForkQuietWakes<never> = { quietRunIds: new Set(), hidden: new Set() };

/** The quiet wakes and the entries they leave out: each quiet run from its start (its first
    message, or the report or notice that woke it, by the mode), but for each unlaunched thread's
    last finished report, a request report with `keepRequestReports` (a host answers inline) and a
    coordinator's delegated question, each of which draws a row or card. */
export function forkQuietWakes<Entry>(
  entries: ReadonlyArray<Entry>,
  read: (entry: Entry) => ForkQuietWakeRead,
  mode: ForkQuietWakeMode,
  options: {
    readonly revealedMessageId: string | null | undefined;
    readonly keepRequestReports: boolean;
  },
): ForkQuietWakes<Entry> {
  const policy = QUIET_WAKE_POLICIES[mode];
  const reads = entries.map(read);
  const finalReply = new Map<RunId, Extract<ForkQuietWakeRead, { kind: "reply" }>>();
  const shown = new Set<RunId>();
  const reported = new Set<RunId>();
  for (const fact of reads) {
    const { runId } = fact;
    if (runId === null) continue;
    switch (fact.kind) {
      case "asks-owner":
      // A started thread is news, whatever the reply says: hiding the run would hide its row.
      case "started-launch":
        shown.add(runId);
        break;
      case "work-report":
      case "delegated-question":
      case "delegated-completion":
        if (policy.reportedRunsOnly && (fact.kind !== "work-report" || isRequestReport(fact))) {
          reported.add(runId);
        }
        break;
      case "prompt":
        if (fact.messageId === options.revealedMessageId || fact.owner) shown.add(runId);
        break;
      case "reply":
        if (fact.messageId === options.revealedMessageId) shown.add(runId);
        finalReply.set(runId, fact);
        break;
      case "other":
        break;
    }
  }
  const quietRunIds = new Set<RunId>();
  for (const [runId, reply] of finalReply) {
    if (shown.has(runId) || (policy.reportedRunsOnly && !reported.has(runId))) continue;
    if (reply.finished && isForkBotQuietReply(reply.text)) quietRunIds.add(runId);
  }
  if (quietRunIds.size === 0) return NO_WAKES;

  const lastByThread = new Map<string, Entry>();
  for (const found of threadReportsOf(entries, reads)) {
    if (found.launchedThreadId !== null || found.report.requestKind !== null) continue;
    lastByThread.set(found.threadId ?? found.report.key, found.entry);
  }
  const keptReports = new Set(lastByThread.values());
  const started = new Set<RunId>();
  const hidden = new Set<Entry>();
  reads.forEach((fact, index) => {
    const { runId } = fact;
    if (runId === null || !quietRunIds.has(runId)) return;
    if (!started.has(runId)) {
      const starts =
        fact.kind === "reply" ||
        fact.kind === "prompt" ||
        (policy.reportStartsRun && fact.kind === "work-report") ||
        (policy.noticeStartsRun &&
          (fact.kind === "delegated-question" || fact.kind === "delegated-completion"));
      if (!starts) return;
      started.add(runId);
    }
    const entry = entries[index]!;
    const kept =
      keptReports.has(entry) ||
      (options.keepRequestReports && isRequestReport(fact)) ||
      (policy.keepsDelegatedQuestions && fact.kind === "delegated-question");
    if (!kept) hidden.add(entry);
  });
  return { quietRunIds, hidden };
}

/** One transcript entry, as the quiet compaction rule reads it. */
export type ForkCompactionRead =
  | {
      /** A `/compact` prompt; `idle` when T3 Code sent it for an idle thread. */
      readonly kind: "compact-command";
      readonly runId: RunId;
      readonly idle: boolean;
    }
  /** An answered "compact before continuing?" question. */
  | { readonly kind: "resume-answer"; readonly runId: RunId }
  | { readonly kind: "compaction"; readonly runId: RunId; readonly failed: boolean }
  | null;

/** A conversation message as the quiet compaction rule reads it. */
export function forkCompactionReadOfMessage(
  message: Parameters<typeof isCompactionCommandMessage>[0] & { readonly runId: RunId | null },
): ForkCompactionRead {
  if (message.runId === null || !isCompactionCommandMessage(message)) return null;
  return {
    kind: "compact-command",
    runId: message.runId,
    idle: idleCompactionOf(message) !== undefined,
  };
}

/** A turn item, with the answer folded into it, as the quiet compaction rule reads it. */
export function forkCompactionReadOfItem(
  item: Pick<OrchestrationV2TurnItem, "type" | "status" | "runId">,
  questionAnswer: Parameters<typeof claudeResumeCompactionAge>[0] | undefined,
): ForkCompactionRead {
  if (item.runId === null) return null;
  if (questionAnswer !== undefined && claudeResumeCompactionAge(questionAnswer) !== null) {
    return { kind: "resume-answer", runId: item.runId };
  }
  return item.type === "compaction"
    ? { kind: "compaction", runId: item.runId, failed: item.status === "failed" }
    : null;
}

/** Why a run compacts: a `/compact` sent without an idle reason, one T3 Code sent for an idle
    thread, an answered "compact before continuing?" question, or the provider on its own. */
type ForkCompactionSource = "explicit" | "idle" | "resume" | "automatic";

const shownCompactionSources = new Set<ForkCompactionSource>(["explicit", "resume"]);

export interface ForkQuietCompactions<Entry> {
  /** Compaction items and idle `/compact` prompts that draw no row. */
  readonly entries: ReadonlySet<Entry>;
  /** Runs whose compaction draws no row. */
  readonly runIds: ReadonlySet<RunId>;
}

/** In a host, every compaction but an explicit `/compact`, the one an answered resume question
    asked for (its run's next compaction), and any that failed. One without a run stays shown:
    nothing can say why it ran, and no working row could stand in for it. */
export function forkQuietCompactions<Entry>(
  entries: ReadonlyArray<Entry>,
  read: (entry: Entry) => ForkCompactionRead,
): ForkQuietCompactions<Entry> {
  const facts = entries.map(read);
  const commands = new Map<RunId, "explicit" | "idle">();
  for (const fact of facts) {
    if (fact?.kind === "compact-command") commands.set(fact.runId, fact.idle ? "idle" : "explicit");
  }
  const askedFor = new Set<RunId>();
  const quietEntries = new Set<Entry>();
  const runIds = new Set<RunId>();
  facts.forEach((fact, index) => {
    if (fact === null) return;
    const { runId } = fact;
    switch (fact.kind) {
      case "compact-command":
        if (commands.get(runId) !== "idle") return;
        break;
      case "resume-answer":
        askedFor.add(runId);
        return;
      case "compaction": {
        const source: ForkCompactionSource =
          commands.get(runId) ?? (askedFor.delete(runId) ? "resume" : "automatic");
        if (shownCompactionSources.has(source) || fact.failed) return;
        break;
      }
    }
    quietEntries.add(entries[index]!);
    runIds.add(runId);
  });
  return { entries: quietEntries, runIds };
}
