/** The fork's queue banners (web ForkQueuedRunsBanner, iOS No3yQueuedRunsBanner) decide sending
 * here, so an upstream queue rule is ported once. See `.fork/customizations.yaml#fork-queued-runs-banner`. */
import type { ThreadQueueWorkflowState } from "./state/threadWorkflows.ts";

type QueueSendWorkflow = Pick<
  ThreadQueueWorkflowState,
  "canSendNow" | "canPromoteToSteer" | "promoteSkipsCompaction"
>;

/** Whether the queue offers Send now or Steer at all. A missing workspace folder holds every send. */
export function forkQueueCanSend(
  workflow: QueueSendWorkflow | null | undefined,
  workspaceMissing: boolean,
): boolean {
  return (
    !workspaceMissing && (workflow?.canSendNow === true || workflow?.canPromoteToSteer === true)
  );
}

/**
 * Whether one queued message can be sent now or steered into the active turn. A fresh context or
 * output schema needs its own turn. It may skip compaction but cannot steer into one.
 * Stop holds promotion until the stopped turn settles.
 */
export function forkQueuedRunCanSend(
  workflow: QueueSendWorkflow | null | undefined,
  run: { readonly startsOwnTurn?: boolean | undefined; readonly stopBlocksPromotion?: boolean },
  workspaceMissing: boolean,
): boolean {
  if (workspaceMissing || !workflow) return false;
  if (workflow.canSendNow) return true;
  return (
    workflow.canPromoteToSteer &&
    run.stopBlocksPromotion !== true &&
    (run.startsOwnTurn !== true || workflow.promoteSkipsCompaction)
  );
}
