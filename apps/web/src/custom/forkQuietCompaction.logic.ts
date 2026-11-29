/**
 * A sprint's or coordinator's compactions that draw no row — see
 * `.fork/customizations.yaml#fork-quiet-live-turn`. The entries stay, so the timeline's own
 * compaction state still reads them; MessagesTimeline.logic leaves them unshown.
 */
import {
  idleCompactionOf,
  isCompactionCommandMessage,
  isOrchestrationV2WorkActive,
  type RunId,
} from "@t3tools/contracts";
import { claudeResumeCompactionAge } from "@t3tools/shared/claudeCompaction";

import type { TimelineEntry } from "~/session-logic";

/** Why a run compacts: a `/compact` sent without an idle reason, one T3 Code sent for an idle
    thread, an answered "compact before continuing?" question, or the provider on its own. */
export type ForkCompactionSource = "explicit" | "idle" | "resume" | "automatic";

const shown = new Set<ForkCompactionSource>(["explicit", "resume"]);

function isCompactionEntry(
  entry: TimelineEntry,
): entry is Extract<TimelineEntry, { kind: "work" }> {
  return entry.kind === "work" && entry.entry.sourceActivityKind === "context-compaction";
}

/** Runs whose `/compact` prompt says why: sent without an idle reason, or by T3 Code for an
    idle thread. */
function commandSources(entries: ReadonlyArray<TimelineEntry>): Map<RunId, "explicit" | "idle"> {
  const sources = new Map<RunId, "explicit" | "idle">();
  for (const entry of entries) {
    if (
      entry.kind === "message" &&
      entry.message.runId !== null &&
      isCompactionCommandMessage(entry.message)
    ) {
      sources.set(
        entry.message.runId,
        idleCompactionOf(entry.message) === undefined ? "explicit" : "idle",
      );
    }
  }
  return sources;
}

export interface ForkQuietCompactions {
  /** Compaction items and idle `/compact` prompts that draw no row. */
  readonly entryIds: ReadonlySet<string>;
  /** Runs whose compaction draws no row. */
  readonly runIds: ReadonlySet<RunId>;
}

const NONE: ForkQuietCompactions = { entryIds: new Set(), runIds: new Set() };

/** In a host, every compaction but an explicit `/compact`, the one an answered resume question
    asked for (its run's next compaction, as upstream folds it), and any that failed. One without
    a run stays shown: nothing can say why it ran, and no working row could stand in for it. */
export function forkQuietCompactions(
  entries: ReadonlyArray<TimelineEntry>,
  forkHosted: boolean,
): ForkQuietCompactions {
  if (!forkHosted) return NONE;
  const commands = commandSources(entries);
  const askedFor = new Set<RunId>();
  const entryIds = new Set<string>();
  const runIds = new Set<RunId>();
  for (const entry of entries) {
    if (entry.kind === "message") {
      const runId = entry.message.runId;
      if (
        runId !== null &&
        commands.get(runId) === "idle" &&
        isCompactionCommandMessage(entry.message)
      ) {
        entryIds.add(entry.id);
        runIds.add(runId);
      }
      continue;
    }
    if (entry.kind !== "work" || !entry.entry.runId) continue;
    const runId = entry.entry.runId;
    const answer = entry.entry.questionAnswer;
    if (answer !== undefined && claudeResumeCompactionAge(answer) !== null) askedFor.add(runId);
    if (!isCompactionEntry(entry)) continue;
    const source: ForkCompactionSource =
      commands.get(runId) ?? (askedFor.delete(runId) ? "resume" : "automatic");
    const payload = entry.entry.structuredPayload;
    if (shown.has(source) || (payload?.type === "compaction" && payload.status === "failed")) {
      continue;
    }
    entryIds.add(entry.id);
    runIds.add(runId);
  }
  return { entryIds, runIds };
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
