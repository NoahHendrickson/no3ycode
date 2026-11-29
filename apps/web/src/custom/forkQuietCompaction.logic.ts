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

/** Each run's compaction source, from its `/compact` prompt or answered resume question. */
function compactionSources(
  entries: ReadonlyArray<TimelineEntry>,
): Map<RunId, ForkCompactionSource> {
  const sources = new Map<RunId, ForkCompactionSource>();
  for (const entry of entries) {
    if (entry.kind === "message" && entry.message.runId !== null) {
      if (isCompactionCommandMessage(entry.message)) {
        sources.set(
          entry.message.runId,
          idleCompactionOf(entry.message) === undefined ? "explicit" : "idle",
        );
      }
    } else if (entry.kind === "work" && entry.entry.runId && entry.entry.questionAnswer) {
      if (claudeResumeCompactionAge(entry.entry.questionAnswer) !== null) {
        sources.set(entry.entry.runId, "resume");
      }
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

/** In a host, every compaction but an explicit `/compact`, an answered resume question's, or one
    that failed (owner, 2026-11-29: parent threads compact often and they don't want to see it). */
export function forkQuietCompactions(
  entries: ReadonlyArray<TimelineEntry>,
  forkHosted: boolean,
): ForkQuietCompactions {
  if (!forkHosted) return NONE;
  const sources = compactionSources(entries);
  const sourceOf = (runId: RunId | null | undefined) =>
    (runId == null ? undefined : sources.get(runId)) ?? "automatic";
  const entryIds = new Set<string>();
  const runIds = new Set<RunId>();
  for (const entry of entries) {
    if (entry.kind === "message") {
      const runId = entry.message.runId;
      if (
        runId !== null &&
        isCompactionCommandMessage(entry.message) &&
        !shown.has(sourceOf(runId))
      ) {
        entryIds.add(entry.id);
        runIds.add(runId);
      }
      continue;
    }
    if (!isCompactionEntry(entry) || shown.has(sourceOf(entry.entry.runId))) continue;
    const payload = entry.entry.structuredPayload;
    if (payload?.type === "compaction" && payload.status === "failed") continue;
    entryIds.add(entry.id);
    if (entry.entry.runId) runIds.add(entry.entry.runId);
  }
  return { entryIds, runIds };
}

/** The run whose quiet compaction is still going, so the working row speaks for it: a quiet
    `/compact` run, or the run of a quiet compaction item that has not finished. */
export function forkQuietActiveCompactionRunId(
  quiet: ForkQuietCompactions,
  runningCompactionRunId: RunId | null,
  activeCompaction: TimelineEntry | undefined,
): RunId | null {
  if (runningCompactionRunId !== null) {
    return quiet.runIds.has(runningCompactionRunId) ? runningCompactionRunId : null;
  }
  if (activeCompaction === undefined || !isCompactionEntry(activeCompaction)) return null;
  const payload = activeCompaction.entry.structuredPayload;
  return quiet.entryIds.has(activeCompaction.id) &&
    payload?.type === "compaction" &&
    isOrchestrationV2WorkActive(payload.status)
    ? (activeCompaction.entry.runId ?? null)
    : null;
}
