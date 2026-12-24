/** What a turn's last reply ends with — see `.fork/customizations.yaml#fork-next-steps`. */
import { forkReplySteps } from "@t3tools/client-runtime/fork-timeline-cards";
import type { RunId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { use } from "react";

import { TimelineRowCtx } from "~/components/chat/timelineRowContext";

import { ForkNeedsYouCard } from "../threadLaunchCards/ForkNeedsYouCard";
import { useForkOffersShown, useForkTimelineCards } from "../threadLaunchCards/forkMergeCards";
import { ForkNextStepsCard } from "./ForkNextSteps";

// Lined up with the composer, so it cancels the reply's inset.
const UNDER_REPLY = "-mx-1 mt-3";

/** The conversation's own offer, under the last reply of the turn that made it, or under the tool
    calls that follow that reply; or the "needs you" card, when that holds the offer. */
export function ForkReplyNextSteps(props: { readonly runId: RunId | null }) {
  const threadRef = use(TimelineRowCtx).threadRef ?? null;
  return threadRef === null ? null : <ReplySteps threadRef={threadRef} runId={props.runId} />;
}

function ReplySteps(props: { readonly threadRef: ScopedThreadRef; readonly runId: RunId | null }) {
  const { threadRef } = props;
  const steps = forkReplySteps(useForkTimelineCards(), props.runId, useForkOffersShown(threadRef));
  if (steps === null) return null;
  return steps.kind === "card" ? (
    <div className={UNDER_REPLY}>
      <ForkNeedsYouCard card={steps.card} hostRef={threadRef} />
    </div>
  ) : (
    <ForkNextStepsCard
      offer={steps.offer}
      threadRef={threadRef}
      dismissible
      className={UNDER_REPLY}
    />
  );
}
