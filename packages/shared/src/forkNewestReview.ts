/** `.fork/customizations.yaml#fork-review-status`: which pending review a waiting thread shows. */
import type {
  OrchestrationV2PendingBackgroundTask,
  OrchestrationV2ProviderThread,
} from "@t3tools/contracts/orchestrationV2";

export interface PendingReview {
  readonly driver: OrchestrationV2ProviderThread["driver"];
  readonly ordinal: number;
}

/**
 * Marks the last started of the listed reviews with its driver. List order cannot tell: the
 * shell reads items by run id as text, run 10 before run 9.
 */
export function markNewestReview(
  tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>,
  reviews: ReadonlyMap<string, PendingReview>,
): ReadonlyArray<OrchestrationV2PendingBackgroundTask> {
  let newest: (PendingReview & { readonly taskId: string }) | null = null;
  for (const { taskId } of tasks) {
    const review = reviews.get(taskId);
    if (review && (newest === null || review.ordinal > newest.ordinal)) {
      newest = { ...review, taskId };
    }
  }
  if (newest === null) return tasks;
  const { taskId, driver } = newest;
  return tasks.map((task) =>
    task.kind === "subagent" && task.taskId === taskId
      ? { ...task, forkReviewDriver: driver }
      : task,
  );
}
