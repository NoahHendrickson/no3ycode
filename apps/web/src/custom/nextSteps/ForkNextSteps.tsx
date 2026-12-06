/**
 * One-click next steps in a conversation — see `.fork/customizations.yaml#fork-next-steps`. The
 * agent's own offer sits under its reply; a thread's offer sits under that thread's row in its
 * project's chat. Both draw the offer the thread's shell has open. A click sends the step as the
 * owner's message to the agent that offered it.
 */
import {
  AuthOrchestrationOperateScope,
  type ForkNextStepsOffer,
  type RunId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { type ReactNode, use } from "react";
import { create } from "zustand";

import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { toastManager } from "~/components/ui/toast";
import { useQuietThreadShell } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";

import { useTellThread } from "../useTellThread";
import { ForkNextStepsCardView } from "./ForkNextStepsCardView";

/** How long a sent step reads "Sent" while the thread's shell catches up and closes the offer. After
    that, an offer still drawn is open again: its owner took the message back. */
const SENT_MS = 5_000;

/** The step sent from each offer, by its place: outside the cards, since the conversation list
    remounts its rows and an offer can show in two places. */
const useSentSteps = create<{ readonly sent: Readonly<Record<string, number>> }>(() => ({
  sent: {},
}));

function forgetSentStep(offerId: string) {
  useSentSteps.setState((state) => ({
    sent: Object.fromEntries(Object.entries(state.sent).filter(([id]) => id !== offerId)),
  }));
}

function ForkNextStepsCard(props: {
  readonly offer: ForkNextStepsOffer;
  readonly threadRef: ScopedThreadRef;
  readonly className: string;
}) {
  const { offer, threadRef } = props;
  const canSend = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const sent = useSentSteps((state) => state.sent[offer.id] ?? null);
  const tellThread = useTellThread();
  const pick = async (index: number) => {
    // Read here, not from the render: two clicks can land before the first one draws.
    if (useSentSteps.getState().sent[offer.id] !== undefined) return;
    useSentSteps.setState((state) => ({ sent: { ...state.sent, [offer.id]: index } }));
    if (await tellThread(threadRef, offer.steps[index]!.label)) {
      setTimeout(() => forgetSentStep(offer.id), SENT_MS);
      return;
    }
    forgetSentStep(offer.id);
    /* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
    toastManager.add({
      type: "error",
      title: "Could not send that step",
      description: "Try again, or type it in the composer.",
    });
    /* oxlint-enable t3code/no-untranslated-copy */
  };
  return (
    <ForkNextStepsCardView
      // A new offer in the same place starts with nothing to confirm.
      key={offer.id}
      steps={offer.steps}
      sent={sent}
      disabled={!canSend}
      onPick={(index) => void pick(index)}
      className={props.className}
    />
  );
}

/** The conversation's own offer, under the last reply of the turn that made it, or under the tool
    calls that follow that reply. Lined up with the composer, so it cancels the reply's inset. */
export function ForkReplyNextSteps(props: { readonly runId: RunId | null }) {
  const threadRef = use(TimelineRowCtx).threadRef ?? null;
  const offer = useQuietThreadShell(threadRef)?.source.forkNextSteps;
  if (threadRef === null || offer === undefined || offer.runId !== props.runId) return null;
  return <ForkNextStepsCard offer={offer} threadRef={threadRef} className="-mx-1 mt-3" />;
}

/** A thread's row over the steps it offers, its arm dropping onto the card. */
export function ForkThreadNextSteps(props: {
  readonly offer: ForkNextStepsOffer;
  readonly threadRef: ScopedThreadRef;
  /** The thread's row, arm down. */
  readonly row: ReactNode;
  /** Cancels the row list's inset, so the card lines up with the composer. */
  readonly className: string;
}) {
  return (
    <div className={props.className}>
      <div className="ps-4 pb-2">{props.row}</div>
      <ForkNextStepsCard offer={props.offer} threadRef={props.threadRef} className="w-full" />
    </div>
  );
}
