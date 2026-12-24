/**
 * The thread tags that make a thread a bot, and its work — see `.fork/customizations.yaml#fork-bots`
 * and `#fork-bot-work-threads`. Shared so the server, the web client and provider-core's subagent
 * builder read one spelling.
 */
import {
  type ForkWorkOwner,
  isListedThreadLineage,
  type OrchestrationV2AppThreadLineage,
  type OrchestrationV2ThreadShell,
  type OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { ThreadId } from "@t3tools/contracts/baseSchemas";

/** The tag that makes a thread a bot. */
export const FORK_BOT_THREAD_TAG = "bot";
/** The old Petal mascot tag, `mascot:<Shape>`, which a subagent never copies. */
const FORK_BOT_MASCOT_TAG_PREFIX = "mascot:";
/** A thread's own note that its owner dismissed an offer (forkNextSteps). */
export const FORK_NEXT_STEPS_DISMISSED_TAG_PREFIX = "next-steps-dismissed:";
/** A lead's own note that it brought a hidden card back to its chat (forkCardExpiry). */
export const FORK_CARD_SHOWN_TAG_PREFIX = "card-shown:";
/** A bot's work carries `bot-work:<bot thread id>`. */
export const FORK_BOT_WORK_TAG_PREFIX = "bot-work:";
/** Set for the session copy a background compaction runs on, so a lead's hooks can tell it apart. */
export const FORK_COMPACTION_COPY_ENV = "T3CODE_COMPACTION_COPY";
/** The rules file in a bot's folder that every thread it launches carries. */
export const FORK_BOT_CREW_FILE = "CREW.md";

/** The tag that makes a thread `botId`'s work. */
export function forkBotWorkTag(botId: string): string {
  return `${FORK_BOT_WORK_TAG_PREFIX}${botId}`;
}

export function forkWorkOwnerRef<E extends string>(
  thread: {
    readonly tags?: readonly string[] | undefined;
    readonly forkWorkOwner?: ForkWorkOwner | undefined;
  },
  here: E,
) {
  if (thread.forkWorkOwner) {
    const { environmentId, threadId } = thread.forkWorkOwner;
    return { environmentId, threadId };
  }
  const local = forkBotWorkOwner(thread.tags);
  return local === null ? null : { environmentId: here, threadId: ThreadId.make(local) };
}

export function forkBotPeers(sources: ReadonlyArray<ScopedThreadRef> | undefined) {
  return [...new Set(sources?.map((source) => source.environmentId))];
}

/** The id of the bot whose work `tags` mark, or null. */
export function forkBotWorkOwner(tags: ReadonlyArray<string> | undefined): string | null {
  const tag = tags?.find((candidate) => candidate.startsWith(FORK_BOT_WORK_TAG_PREFIX));
  return tag === undefined ? null : tag.slice(FORK_BOT_WORK_TAG_PREFIX.length);
}

export function isForkBotThread(tags: ReadonlyArray<string> | undefined): boolean {
  return tags?.includes(FORK_BOT_THREAD_TAG) === true;
}

/** The second tag that makes a bot a sprint — see `.fork/customizations.yaml#fork-sprints`. A
    subagent inherits it without `bot`, so a sprint is always both. */
export const FORK_SPRINT_TAG = "sprint";

export function isForkSprintThread(tags: ReadonlyArray<string> | undefined): boolean {
  return isForkBotThread(tags) && tags?.includes(FORK_SPRINT_TAG) === true;
}

/** The one definition of a project's lead: a listed sprint. Its side chats carry its tags too. */
export function isForkProjectLead(thread: {
  readonly tags?: ReadonlyArray<string> | undefined;
  readonly lineage: OrchestrationV2AppThreadLineage;
}): boolean {
  return isForkSprintThread(thread.tags) && isListedThreadLineage(thread.lineage);
}

/** The tag that makes a thread a coordinator — see `.fork/customizations.yaml#fork-coordinator-threads`.
    Here, beside the bot tags, so the server words its notices to one by the same spelling. */
export const FORK_COORDINATOR_TAG = "coordinator";
export const FORK_COORDINATOR_RULE =
  "Favor using subagents in parallel. Use your judgment on routine next steps and bring the results back here.";

/** Membership and coordination are independent. Only a listed conversation can host delegates. */
export function canForkCoordinate(
  thread: Pick<OrchestrationV2ThreadShell, "tags" | "lineage" | "delegatedFrom" | "forkWorkOwner">,
): boolean {
  return (
    !isForkBotThread(thread.tags) &&
    thread.delegatedFrom == null &&
    isListedThreadLineage(thread.lineage)
  );
}

export const COORDINATOR_MEMORY_DIRECTORY = "coordinators";

/** Relative to the owning environment's scratch root, never the checkout. */
export function coordinatorFolderPath(threadId: string): string {
  return `${COORDINATOR_MEMORY_DIRECTORY}/thread-${encodeURIComponent(threadId)}`;
}

export function coordinatorMemoryPath(threadId: string): string {
  return `${coordinatorFolderPath(threadId)}/MEMORY.md`;
}

/* fork:begin fork-thread-to-sprint — see .fork/customizations.yaml#fork-thread-to-sprint */
export function sprintRevision(
  thread: Pick<OrchestrationV2ThreadShell, "projectId" | "worktreePath" | "modelSelection">,
  runs: readonly OrchestrationV2Run[],
) {
  const last = runs.reduce<OrchestrationV2Run | undefined>(
    (a, b) => (!a || a.ordinal < b.ordinal ? b : a),
    undefined,
  );
  return JSON.stringify([
    thread.projectId,
    thread.worktreePath,
    thread.modelSelection,
    last?.id,
    last?.status,
  ]);
}

export function canForkStartSprint(
  thread: Parameters<typeof canForkCoordinate>[0] &
    Pick<
      OrchestrationV2ThreadShell,
      "archivedAt" | "deletedAt" | "handoff" | "scheduledTaskId" | "workflowRun"
    >,
) {
  return (
    canForkCoordinate(thread) &&
    !thread.tags?.includes(FORK_COORDINATOR_TAG) &&
    !thread.tags?.includes(FORK_SPRINT_TAG) &&
    !thread.forkWorkOwner &&
    forkBotWorkOwner(thread.tags) === null &&
    thread.archivedAt === null &&
    thread.deletedAt === null &&
    !thread.scheduledTaskId &&
    !thread.workflowRun &&
    (!thread.handoff || thread.handoff.state === "failed")
  );
}
/* fork:end fork-thread-to-sprint */
export function isForkCoordinatorThread(thread: Parameters<typeof canForkCoordinate>[0]): boolean {
  return thread.tags?.includes(FORK_COORDINATOR_TAG) === true && canForkCoordinate(thread);
}

/** The tags a subagent inherits from its parent: every one but a bot's identity and the
    coordinator switch, so a bot's subagent is never another bot, nor a coordinator's another
    coordinator, and what its own chat dismissed or brought back. */
export function forkSubagentTags(
  tags: ReadonlyArray<string> | undefined,
): ReadonlyArray<string> | undefined {
  return tags?.filter(
    (tag) =>
      tag !== FORK_BOT_THREAD_TAG &&
      tag !== FORK_COORDINATOR_TAG &&
      !tag.startsWith(FORK_BOT_MASCOT_TAG_PREFIX) &&
      !tag.startsWith(FORK_NEXT_STEPS_DISMISSED_TAG_PREFIX) &&
      !tag.startsWith(FORK_CARD_SHOWN_TAG_PREFIX),
  );
}

/** The server's work-report message ids (fork-bot-work-reports): the prefix, then the reporting
    thread's id and the run or request. A notice that sends the bot to all of its work (and so
    stands for later reports while it waits) or one about its own thread only, each a report or
    the quiet notice of a turn the owner watched. */
export const FORK_BOT_WORK_REPORT_PREFIX = "message:fork-bot-work-report:";
export const FORK_BOT_WORK_SEEN_PREFIX = "message:fork-bot-work-seen:";
export const FORK_BOT_WORK_NOTE_PREFIX = "message:fork-bot-work-note:";
export const FORK_BOT_WORK_SEEN_NOTE_PREFIX = "message:fork-bot-work-seen-note:";
export const FORK_BOT_WORK_REPORT_PREFIXES: ReadonlyArray<string> = [
  FORK_BOT_WORK_REPORT_PREFIX,
  FORK_BOT_WORK_SEEN_PREFIX,
  FORK_BOT_WORK_NOTE_PREFIX,
  FORK_BOT_WORK_SEEN_NOTE_PREFIX,
];

/** The message id prefix of the server's notice of a delegated child's question
    (DelegatedTaskQuestionReactor): then the parent's thread id, a colon, the child's request id. */
export const FORK_DELEGATED_QUESTION_MESSAGE_PREFIX = "message:delegated-task-question:";
/** The thread id prefix of a delegate_task child (provider-core IdAllocator delegatedTaskThread). */
export const FORK_DELEGATED_TASK_THREAD_PREFIX = "thread:delegated-task:";

/** A delegate_task child in a checkout other than its parent's: its work is its own, so it never
    settles with its parent, even after the parent moves (a native subagent always does). The
    settlement store's getSettlementCandidates asks the same question in SQL. */
export function isForkOwnCheckoutDelegate(
  thread: { readonly id: string; readonly worktreePath: string | null },
  parent: { readonly worktreePath: string | null },
): boolean {
  return (
    thread.id.startsWith(FORK_DELEGATED_TASK_THREAD_PREFIX) &&
    thread.worktreePath !== parent.worktreePath
  );
}

/** What a bot replies when a wake found nothing. */
export const FORK_BOT_QUIET_REPLY = "Nothing to report.";
const quietReply = FORK_BOT_QUIET_REPLY.toLowerCase();
/** The quiet reply lowercased, with and without its full stop: the forms a reply is compared in. */
export const FORK_BOT_QUIET_REPLIES: ReadonlyArray<string> = [
  quietReply.replace(/\.$/, ""),
  quietReply,
];

/** Whether a bot's reply is the quiet one, ignoring case. Trims only what the server's report
    query trims (space, tab, CR, LF), so both sides agree on every reply. */
export function isForkBotQuietReply(text: string): boolean {
  return FORK_BOT_QUIET_REPLIES.includes(
    text.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "").toLowerCase(),
  );
}
