/**
 * Timeline entries read into client-runtime forkQuietTranscript's quiet wake rules — see
 * `.fork/customizations.yaml#fork-quiet-transcript`. Applied where the timeline picks the entries
 * it shows, so rewind targets, which read every entry, still count the hidden runs.
 */
import {
  type ForkQuietWakeMode,
  type ForkQuietWakeRead,
  type ForkQuietWakes,
  forkQuietReadOfItem,
  forkQuietReadOfMessage,
  forkQuietWakes,
} from "@t3tools/client-runtime/fork-quiet-transcript";
import type { MessageId, RunId } from "@t3tools/contracts/baseSchemas";

import type { TimelineEntry } from "~/session-logic";

/** The run an entry belongs to, user messages and events included (unlike the fold helpers). */
function entryOwningRunId(entry: TimelineEntry): RunId | null {
  switch (entry.kind) {
    case "message":
      return entry.message.runId;
    case "proposed-plan":
      return entry.proposedPlan.runId;
    case "html-render":
    case "home-widget":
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

/** A timeline entry as the shared quiet wake rules read it; `finished` says whether a reply's run
    completed without failing. */
export function readTimelineEntry(
  entry: TimelineEntry,
  finished: (entry: TimelineEntry) => boolean,
): ForkQuietWakeRead {
  switch (entry.kind) {
    case "message":
      return forkQuietReadOfMessage(
        entry.message,
        entry.message.role === "assistant" && finished(entry),
      );
    case "fork-thread-launch": {
      const { threadId, callStatus } = entry.launch;
      return callStatus === "started"
        ? { kind: "started-launch", runId: entry.runId, threadId }
        : { kind: "other", runId: entry.runId };
    }
    case "work":
    case "event": {
      const item =
        entry.kind === "event"
          ? entry.projectedItem.item
          : (entry.entry.projectedItem?.item ?? entry.entry.structuredPayload);
      // The entry's run decides, as the rest of the timeline reads it.
      if (item !== undefined)
        return { ...forkQuietReadOfItem(item), runId: entryOwningRunId(entry) };
      break;
    }
  }
  return { kind: "other", runId: entryOwningRunId(entry) };
}

const NO_WAKES: ForkQuietWakes<TimelineEntry> = { quietRunIds: new Set(), hidden: new Set() };

/** The quiet wakes a timeline hides, by its host's mode (none without one). Failed runs are read
    only when a mode applies; paged-in history without attempts counts only the unsettled run as
    unfinished. */
export function quietWakesOf(
  entries: ReadonlyArray<TimelineEntry>,
  mode: ForkQuietWakeMode | null | undefined,
  input: {
    readonly unsettledRunId: RunId | null;
    readonly failedRunIds: () => ReadonlySet<RunId>;
    readonly revealedMessageId: MessageId | null | undefined;
    readonly keepRequestReports: boolean;
  },
): ForkQuietWakes<TimelineEntry> {
  if (mode == null) return NO_WAKES;
  const failed = input.failedRunIds();
  const finished = (entry: TimelineEntry) => {
    const runId = entryOwningRunId(entry);
    if (runId === null || failed.has(runId)) return false;
    return entry.attempt ? entry.attempt.status === "completed" : runId !== input.unsettledRunId;
  };
  return forkQuietWakes(entries, (entry) => readTimelineEntry(entry, finished), mode, input);
}
