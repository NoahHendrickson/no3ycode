/**
 * A thread's run revision — see `.fork/customizations.yaml#fork-sprints`. A sprint's folder reads
 * are keyed by it, so a read never lands before the runs that wrote the files.
 */
import type { OrchestrationV2Run } from "@t3tools/contracts/orchestrationV2";

/** A run that has finished: it writes nothing more. */
const SETTLED_RUN_STATUSES: ReadonlySet<string> = new Set([
  "completed",
  "interrupted",
  "failed",
  "cancelled",
  "rolled_back",
]);

/** Changes whenever one of the runs starts or settles, any run, not only the latest. Counts
    suffice because a run's status only moves forward. */
export function threadRunsRevision(
  runs: ReadonlyArray<Pick<OrchestrationV2Run, "status">>,
): string {
  const settled = runs.filter((run) => SETTLED_RUN_STATUSES.has(run.status)).length;
  const begun = runs.filter((run) => run.status !== "preparing" && run.status !== "queued").length;
  return `${runs.length}:${begun}:${settled}:${runs.at(-1)?.status ?? "none"}`;
}
