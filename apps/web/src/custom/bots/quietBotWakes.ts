/**
 * Timeline entries read into client-runtime forkQuietTranscript's quiet wake rules — see
 * `.fork/customizations.yaml#fork-quiet-transcript`. Applied where the timeline picks the entries
 * it shows, so rewind targets, which read every entry, still count the hidden runs.
 */
import {
  type ForkQuietWakeMode,
  type ForkQuietWakeRead,
  forkQuietWakeRunIds,
  forkWithoutQuietRuns,
} from "@t3tools/client-runtime/fork-quiet-transcript";
import type { MessageId, RunId } from "@t3tools/contracts";

import type { TimelineEntry } from "~/session-logic";

import {
  forkWorkReportOfEntry,
  isForkDelegatedCompletionReport,
  isForkDelegatedQuestionReport,
} from "../forkWorkReports";

/** Whose quiet wakes a timeline hides: a bot's (a sprint) or a coordinator's. */
export type QuietWakeMode = ForkQuietWakeMode;

/** The run an entry belongs to, user messages and events included (unlike the fold helpers). */
function entryOwningRunId(entry: TimelineEntry): RunId | null {
  switch (entry.kind) {
    case "message":
      return entry.message.runId;
    case "proposed-plan":
      return entry.proposedPlan.runId;
    case "html-render":
    case "mcp-app":
    case "sent-message":
    case "fork-thread-launch":
      return entry.runId;
    case "work":
      return entry.entry.runId ?? null;
    case "event":
      return entry.projectedItem.item.runId;
  }
}

/** The owner answered or approved something in the run; the answer folds into this entry. */
function asksOwner(entry: TimelineEntry): boolean {
  const type =
    entry.kind === "work"
      ? entry.entry.itemType
      : entry.kind === "event"
        ? entry.projectedItem.item.type
        : undefined;
  return type === "user_input_request" || type === "approval_request";
}

function readEntry(entry: TimelineEntry): ForkQuietWakeRead {
  const runId = entryOwningRunId(entry);
  if (entry.kind === "message") {
    const { message } = entry;
    if (message.role === "assistant") {
      return {
        kind: "reply",
        runId,
        messageId: message.id,
        text: message.text,
        ...(entry.attempt === undefined ? {} : { attemptStatus: entry.attempt.status }),
      };
    }
    return {
      kind: "prompt",
      runId,
      messageId: message.id,
      owner:
        message.role === "user" &&
        (message.createdBy ?? "user") === "user" &&
        message.scheduledTaskId === undefined,
    };
  }
  if (entry.kind === "fork-thread-launch") {
    const { threadId, callStatus } = entry.launch;
    return callStatus === "started"
      ? { kind: "started-launch", runId, threadId }
      : { kind: "other", runId };
  }
  if (asksOwner(entry)) return { kind: "asks-owner", runId };
  if (isForkDelegatedQuestionReport(entry)) return { kind: "delegated-question", runId };
  if (isForkDelegatedCompletionReport(entry)) return { kind: "delegated-completion", runId };
  const report = forkWorkReportOfEntry(entry);
  return report === null ? { kind: "other", runId } : { kind: "work-report", runId, report };
}

const reads = new WeakMap<TimelineEntry, ForkQuietWakeRead>();

/** A timeline entry as the shared quiet wake rules read it, once per entry. */
export function quietWakeReadOf(entry: TimelineEntry): ForkQuietWakeRead {
  let fact = reads.get(entry);
  if (fact === undefined) {
    fact = readEntry(entry);
    reads.set(entry, fact);
  }
  return fact;
}

/** Runs the owner never touched whose attempt completed on the quiet reply
    (forkQuietWakeRunIds). */
export function quietBotWakeRunIds(
  entries: ReadonlyArray<TimelineEntry>,
  mode: QuietWakeMode,
  input: {
    readonly unsettledRunId: RunId | null;
    readonly failedRunIds: ReadonlySet<RunId>;
    readonly revealedMessageId: MessageId | null | undefined;
  },
): ReadonlySet<RunId> {
  return forkQuietWakeRunIds(entries, quietWakeReadOf, mode, input);
}

const NO_RUNS: ReadonlySet<RunId> = new Set();

/** The quiet runs a timeline hides, by its host's mode (none without one). Failed runs are read
    only when a mode applies. */
export function quietWakeRunIdsOf(
  entries: ReadonlyArray<TimelineEntry>,
  mode: QuietWakeMode | null | undefined,
  input: {
    readonly unsettledRunId: RunId | null;
    readonly failedRunIds: () => ReadonlySet<RunId>;
    readonly revealedMessageId: MessageId | null | undefined;
  },
): ReadonlySet<RunId> {
  if (mode == null) return NO_RUNS;
  return quietBotWakeRunIds(entries, mode, { ...input, failedRunIds: input.failedRunIds() });
}

const NO_REPORTS: ReadonlySet<string> = new Set();

/** Drops each run from its start (forkWithoutQuietRuns). A resumed subagent card listed earlier
    keeps its turn. `keepReportIds` are reports that stay as their thread's row. */
export function withoutRuns(
  entries: ReadonlyArray<TimelineEntry>,
  runIds: ReadonlySet<RunId>,
  mode: QuietWakeMode,
  keepRequestReports = false,
  keepReportIds = NO_REPORTS,
): ReadonlyArray<TimelineEntry> {
  if (runIds.size === 0) return entries;
  return forkWithoutQuietRuns(entries, quietWakeReadOf, runIds, mode, {
    keepRequestReports,
    keep: new Set(entries.filter((entry) => keepReportIds.has(entry.id))),
  });
}
