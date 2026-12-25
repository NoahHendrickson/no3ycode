/**
 * The no3y Automations screen's rules — see `.fork/customizations.yaml#no3y-mobile-redesign`:
 * runs that need you first, then working, then the rest by recency, a page at a time, and each
 * automation tile's result line.
 */
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { reportedScheduledRunStatus, type ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { mSource } from "gt-react-native";

import { formatNextScheduledTaskRun } from "../src/features/settings/scheduledTaskPresentation";
import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";

export const NO3Y_RUNS_PAGE = 25;

export type No3yRunGroup = "needs-you" | "working" | "recent";

export function no3yRunGroup(kind: SidebarV2CardStatusKind | null): No3yRunGroup {
  switch (kind) {
    case "approval":
    case "input":
    case "action":
    case "request":
    case "limited":
    case "failed":
    case "woke":
      return "needs-you";
    case "working":
    case "waiting":
    case "review":
    case "monitoring":
      return "working";
    default:
      return "recent";
  }
}

/** Groups runs (already newest first), keeping order inside each group, up to `limit` runs. */
export function groupNo3yRuns<Run>(
  runs: ReadonlyArray<Run>,
  kindOf: (run: Run) => SidebarV2CardStatusKind | null,
  limit: number,
): ReadonlyArray<{ readonly group: No3yRunGroup; readonly runs: ReadonlyArray<Run> }> {
  const order: ReadonlyArray<No3yRunGroup> = ["needs-you", "working", "recent"];
  const byGroup = new Map<No3yRunGroup, Run[]>(order.map((group) => [group, []]));
  for (const run of runs) byGroup.get(no3yRunGroup(kindOf(run)))!.push(run);
  let left = limit;
  return order.flatMap((group) => {
    const shown = byGroup.get(group)!.slice(0, Math.max(0, left));
    left -= shown.length;
    return shown.length === 0 ? [] : [{ group, runs: shown }];
  });
}

/**
 * An automation tile's result line and mark: a queued or running last run, then Paused when off, then a failed one,
 * then the next run, then how long since the last one.
 */
export function no3yAutomationTileStatus(
  task: Pick<
    ScheduledTask,
    "enabled" | "lastRunStatus" | "lastRunQueued" | "lastRunInProgress" | "lastRunAt" | "nextRunAt"
  >,
  now: number,
): { readonly line: string; readonly mark: Exclude<SidebarV2CardStatusKind, "review"> | null } {
  const runStatus = reportedScheduledRunStatus(task);
  if (runStatus === "queued") return { line: "Queued", mark: "waiting" };
  if (runStatus === "running") return { line: "Running now", mark: "working" };
  if (!task.enabled) return { line: "Paused", mark: null };
  if (runStatus === "failed") return { line: "Last run failed", mark: "failed" };
  if (task.nextRunAt !== null) {
    return { line: formatNextScheduledTaskRun(task.nextRunAt, now), mark: null };
  }
  if (task.lastRunAt !== null) {
    return {
      line: `Last run ${formatCompactRelativeTime(task.lastRunAt, mSource, now)} ago`,
      mark: null,
    };
  }
  return { line: "Not run yet", mark: null };
}
