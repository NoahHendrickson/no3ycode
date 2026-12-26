/**
 * Keeps a stretch of work readable when it launches subagents: its steps first, as one summary
 * row, then its subagents, as one batch with one line each. See `.fork/customizations.yaml#fork-subagent-spawn-card`.
 */
import { timelineEntryRunId } from "~/components/chat/MessagesTimeline.logic";
import { subagentResumedSince } from "~/components/chat/V2LifecycleRow.logic";
import { type TimelineEntry, workLogEntryIsToolLike } from "~/session-logic";

type Part = "step" | "subagent" | "carried";

/** The entry's part in a stretch; null for one that keeps its place and ends the stretch. */
function partOf(entry: TimelineEntry, unshownIds: ReadonlySet<string>): Part | null {
  if (unshownIds.has(entry.id) || entry.kind === "fork-thread-launch") return "carried";
  if (entry.kind === "event") {
    return entry.projectedItem.item.type === "subagent" ? "subagent" : null;
  }
  if (entry.kind !== "work") return null;
  const { itemType, questionAnswer, requestKind, sourceActivityKind } = entry.entry;
  if (itemType === "todo_list") return "step";
  return workLogEntryIsToolLike(entry.entry) &&
    questionAnswer === undefined &&
    requestKind === undefined &&
    itemType !== "approval_request" &&
    itemType !== "user_input_request" &&
    itemType !== "error" &&
    itemType !== "notification" &&
    itemType !== "system_notice" &&
    sourceActivityKind !== "context-compaction" &&
    sourceActivityKind !== "runtime.error"
    ? "step"
    : null;
}

const runOf = (entry: TimelineEntry) =>
  entry.kind === "event" ? entry.projectedItem.item.runId : timelineEntryRunId(entry);

/** The finish notices a turn's own subagent lines already say: a line reads "Finished", "Failed"
    or "Stopped" once its subagent ends. A notice keeps its row when the subagent has worked again
    since, or when its line is in another attempt, whose fold can hide it. */
export function finishNoticesOnLines(entries: ReadonlyArray<TimelineEntry>): ReadonlySet<string> {
  const lines = new Map<string, Extract<TimelineEntry, { kind: "event" }>>();
  const ids = new Set<string>();
  for (const entry of entries) {
    if (entry.kind === "event" && entry.projectedItem.item.type === "subagent") {
      const { subagentId, childThreadId } = entry.projectedItem.item;
      lines.set(subagentId, entry);
      if (childThreadId !== null) lines.set(childThreadId, entry);
      continue;
    }
    const item = entry.kind === "work" ? entry.entry.projectedItem?.item : undefined;
    if (item?.type !== "notification" || item.runId === null) continue;
    const { outcome, source } = item;
    if (outcome !== "completed" && outcome !== "failed" && outcome !== "cancelled") continue;
    const agents =
      source.kind === "delegated_task"
        ? source.taskIds
        : source.kind === "subagent" && source.childThreadId !== undefined
          ? [source.childThreadId]
          : [];
    const shown = agents.every((id) => {
      const line = lines.get(id);
      const agent = line?.projectedItem.item;
      return (
        agent !== undefined &&
        agent.runId === item.runId &&
        line?.attempt?.id === entry.attempt?.id &&
        agent.status !== "idle" &&
        !subagentResumedSince(agent, entry.createdAt)
      );
    });
    if (agents.length > 0 && shown) ids.add(entry.id);
  }
  return ids;
}

/** Puts each stretch's subagents after its steps; `unshownIds` draw no row, so they never end a
    stretch. While the turn works, the steps since the last subagent or unshown entry stay last:
    the status line reads the running step from there. */
export function subagentsAfterSteps(
  entries: ReadonlyArray<TimelineEntry>,
  options: { readonly working: boolean; readonly unshownIds: ReadonlySet<string> },
): ReadonlyArray<TimelineEntry> {
  const part = (entry: TimelineEntry) => partOf(entry, options.unshownIds);
  if (!entries.some((entry) => part(entry) === "subagent")) return entries;
  const ordered: TimelineEntry[] = [];
  let stretch: TimelineEntry[] = [];
  const flush = (live: boolean) => {
    const closed = live
      ? stretch.findLastIndex(
          (entry) => part(entry) === "subagent" || options.unshownIds.has(entry.id),
        ) + 1
      : stretch.length;
    const settled = stretch.slice(0, closed);
    for (const wanted of ["step", "subagent", "carried"] as const) {
      ordered.push(...settled.filter((entry) => part(entry) === wanted));
    }
    ordered.push(...stretch.slice(closed));
    stretch = [];
  };
  for (const entry of entries) {
    const first = stretch[0];
    if (
      first !== undefined &&
      (runOf(first) !== runOf(entry) || first.attempt?.id !== entry.attempt?.id)
    ) {
      flush(false);
    }
    if (part(entry) === null) {
      flush(false);
      ordered.push(entry);
    } else {
      stretch.push(entry);
    }
  }
  flush(options.working);
  return ordered;
}
