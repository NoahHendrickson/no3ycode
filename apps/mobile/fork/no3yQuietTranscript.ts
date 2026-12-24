/**
 * What a sprint's or coordinator's phone transcript leaves out — see
 * `.fork/customizations.yaml#fork-quiet-transcript`: its quiet wakes and automatic compactions,
 * by the rules the Mac uses (client-runtime forkQuietTranscript), dropped before the feed folds.
 */
import {
  type ForkCompactionRead,
  type ForkQuietWakeRead,
  forkCompactionReadOfItem,
  forkCompactionReadOfMessage,
  forkQuietCompactions,
  forkQuietReadOfItem,
  forkQuietReadOfMessage,
  forkQuietWakes,
} from "@t3tools/client-runtime/fork-quiet-transcript";
import type { RunId } from "@t3tools/contracts/baseSchemas";

import {
  failedFeedRunIds,
  type ThreadFeedActivity,
  type ThreadFeedEntry,
} from "@t3tools/client-runtime/work-log/thread-feed";
import type { No3yHostKind } from "./no3yHostSheet";

/** One feed entry, or one activity of a work group: a group can hold several launches. */
interface Unit {
  readonly entry: ThreadFeedEntry;
  readonly activity: ThreadFeedActivity | null;
}

function unitsOf(feed: ReadonlyArray<ThreadFeedEntry>): Unit[] {
  const units: Unit[] = [];
  for (const entry of feed) {
    if (entry.type === "activity-group") {
      for (const activity of entry.activities) units.push({ entry, activity });
    } else {
      units.push({ entry, activity: null });
    }
  }
  return units;
}

/** Runs that did not end well: a failure, or the owner stopping them. */
function unfinishedRunIds(
  feed: ReadonlyArray<ThreadFeedEntry>,
  failedRunId: RunId | null,
): ReadonlySet<RunId> {
  const runIds = new Set(failedFeedRunIds(feed, null));
  if (failedRunId !== null) runIds.add(failedRunId);
  for (const entry of feed) {
    if (entry.type !== "activity-group") continue;
    for (const activity of entry.activities) {
      const item = activity.projectedItem.item;
      if (item.type === "run_interrupt_result" && item.runId !== null) runIds.add(item.runId);
    }
  }
  return runIds;
}

function readCompaction({ entry, activity }: Unit): ForkCompactionRead {
  if (activity !== null) {
    return forkCompactionReadOfItem(activity.projectedItem.item, activity.workEntry.questionAnswer);
  }
  return entry.type === "message" ? forkCompactionReadOfMessage(entry.message) : null;
}

export interface No3yQuietFeed {
  readonly feed: ReadonlyArray<ThreadFeedEntry>;
  /** The quiet wakes left out, whose kept reports join the reply before them. */
  readonly quietRunIds: ReadonlySet<RunId>;
}

/**
 * A host's feed without its quiet wakes and quiet compactions; the same array when nothing hides.
 * Messages carry no attempt here, so only the unsettled run counts as unfinished, and a run with
 * an error or a stop always shows. The revealed message (a jump's target) and its run show.
 */
export function no3yQuietFeed(
  feed: ReadonlyArray<ThreadFeedEntry>,
  host: No3yHostKind,
  run: { readonly unsettledRunId: RunId | null; readonly failedRunId: RunId | null },
  revealedMessageId: string | null,
): No3yQuietFeed {
  const units = unitsOf(feed);
  const unfinished = unfinishedRunIds(feed, run.failedRunId);
  const readWake = ({ entry, activity }: Unit): ForkQuietWakeRead => {
    if (activity !== null) return forkQuietReadOfItem(activity.projectedItem.item);
    if (entry.type !== "message") return { kind: "other", runId: entry.runId };
    const { runId } = entry.message;
    return forkQuietReadOfMessage(
      entry.message,
      runId !== null && runId !== run.unsettledRunId && !unfinished.has(runId),
    );
  };
  const wakes = forkQuietWakes(units, readWake, host === "sprint" ? "bot" : "coordinator", {
    revealedMessageId,
    keepRequestReports: true,
  });
  const compactions = forkQuietCompactions(units, readCompaction).entries;
  const shows = (unit: Unit) =>
    (!wakes.hidden.has(unit) && !compactions.has(unit)) ||
    (unit.entry.type === "message" && unit.entry.id === revealedMessageId);
  if (units.every(shows)) return { feed, quietRunIds: wakes.quietRunIds };

  const out: ThreadFeedEntry[] = [];
  let index = 0;
  for (const entry of feed) {
    if (entry.type !== "activity-group") {
      if (shows(units[index]!)) out.push(entry);
      index += 1;
      continue;
    }
    const activities = entry.activities.filter((_, offset) => shows(units[index + offset]!));
    index += entry.activities.length;
    if (activities.length === entry.activities.length) out.push(entry);
    else if (activities.length > 0) out.push({ ...entry, activities });
  }
  return { feed: out, quietRunIds: wakes.quietRunIds };
}
