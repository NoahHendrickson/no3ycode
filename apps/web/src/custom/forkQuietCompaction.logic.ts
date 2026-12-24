/**
 * A host's compactions that draw no row, by client-runtime forkQuietTranscript — see
 * `.fork/customizations.yaml#fork-quiet-live-turn`. The entries stay, so the timeline's own
 * compaction state still reads them; MessagesTimeline.logic leaves them unshown.
 */
import {
  type ForkCompactionRead,
  forkCompactionReadOfItem,
  forkCompactionReadOfMessage,
  forkQuietCompactions as sharedQuietCompactions,
} from "@t3tools/client-runtime/fork-quiet-transcript";
import { isOrchestrationV2WorkActive } from "@t3tools/contracts/orchestrationV2";
import type { RunId } from "@t3tools/contracts/baseSchemas";

import type { TimelineEntry } from "~/session-logic";

function isCompactionEntry(
  entry: TimelineEntry,
): entry is Extract<TimelineEntry, { kind: "work" }> {
  return entry.kind === "work" && entry.entry.sourceActivityKind === "context-compaction";
}

function readCompaction(entry: TimelineEntry): ForkCompactionRead {
  if (entry.kind === "message") return forkCompactionReadOfMessage(entry.message);
  // The entry's run decides, as the timeline's own compaction state reads it.
  if (entry.kind !== "work" || !entry.entry.runId) return null;
  const item = entry.entry.structuredPayload ?? entry.entry.projectedItem?.item;
  return item === undefined ? null : forkCompactionReadOfItem(item, entry.entry.questionAnswer);
}

export interface ForkQuietCompactions {
  /** Compaction items and idle `/compact` prompts that draw no row. */
  readonly entryIds: ReadonlySet<string>;
  /** Runs whose compaction draws no row. */
  readonly runIds: ReadonlySet<RunId>;
}

const NONE: ForkQuietCompactions = { entryIds: new Set(), runIds: new Set() };

/** In a host, the compactions client-runtime forkQuietCompactions leaves out: all but an explicit
    `/compact`, an answered resume question's, and a failed one. */
export function forkQuietCompactions(
  entries: ReadonlyArray<TimelineEntry>,
  forkHosted: boolean,
): ForkQuietCompactions {
  if (!forkHosted) return NONE;
  const quiet = sharedQuietCompactions(entries, readCompaction);
  return { entryIds: new Set([...quiet.entries].map((entry) => entry.id)), runIds: quiet.runIds };
}

/** The run whose quiet compaction is still going, so the working row speaks for it: a quiet
    `/compact` run, or the run of the latest quiet compaction item `isLive` still counts (the
    timeline's own test: in progress, in the unsettled run). */
export function forkQuietActiveCompactionRunId(
  quiet: ForkQuietCompactions,
  runningCompactionRunId: RunId | null,
  entries: ReadonlyArray<TimelineEntry>,
  isLive: (entry: Extract<TimelineEntry, { kind: "work" }>["entry"]) => boolean,
): RunId | null {
  if (runningCompactionRunId !== null) {
    return quiet.runIds.has(runningCompactionRunId) ? runningCompactionRunId : null;
  }
  const live = entries.findLast((entry): entry is Extract<TimelineEntry, { kind: "work" }> => {
    if (!isCompactionEntry(entry) || !quiet.entryIds.has(entry.id) || !isLive(entry.entry)) {
      return false;
    }
    const payload = entry.entry.structuredPayload;
    return payload?.type === "compaction" && isOrchestrationV2WorkActive(payload.status);
  });
  return live?.entry.runId ?? null;
}
