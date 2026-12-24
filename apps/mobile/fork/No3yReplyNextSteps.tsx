/** What a turn's last reply ends with on the phone — see
    `.fork/customizations.yaml#fork-next-steps`. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { forkReplySteps } from "@t3tools/client-runtime/fork-timeline-cards";
import type { EnvironmentId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";

import { No3yNeedsYouCard } from "./No3yNeedsYouCard";
import { No3yNextStepsCard } from "./No3yNextSteps";
import { useNo3yOffersShown, useNo3yTimelineCards } from "./no3yTimelineCards";

/** The turn's own offer, or the "needs you" card, when that holds the offer. */
export function No3yReplyNextSteps(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly runId: RunId | null;
  /** The feed entry it stands in. */
  readonly listId: string;
}) {
  const threadRef = scopeThreadRef(props.environmentId, props.threadId);
  const steps = forkReplySteps(useNo3yTimelineCards(), props.runId, useNo3yOffersShown(threadRef));
  if (steps === null) return null;
  return steps.kind === "card" ? (
    <No3yNeedsYouCard listId={props.listId} card={steps.card} flush />
  ) : (
    <No3yNextStepsCard thread={threadRef} offer={steps.offer} />
  );
}
