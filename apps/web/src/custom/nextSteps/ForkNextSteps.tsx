/**
 * One-click next steps in a conversation — see `.fork/customizations.yaml#fork-next-steps`. The
 * agent's own offer sits under its reply; a thread's offer sits under that thread's row in its
 * project's chat. A click sends the step as the owner's message to the agent that offered it.
 */
import { isForkThreadOfferOpen } from "@t3tools/client-runtime/fork-next-steps";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  AuthOrchestrationOperateScope,
  type ForkNextSteps,
  type ForkNextStepsOffer,
  type ScopedThreadRef,
  type ThreadId,
} from "@t3tools/contracts";
import { createContext, type ReactNode, use } from "react";
import { create } from "zustand";

import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { toastManager } from "~/components/ui/toast";
import type { TimelineEntry } from "~/session-logic";
import { useEnvironmentScope } from "~/state/session";

import { useTellThread } from "../useTellThread";
import { ForkNextStepsCardView } from "./ForkNextStepsCardView";
import {
  type ConversationNextSteps,
  NO_NEXT_STEPS,
  nextStepsKey,
  readNextStepsKey,
} from "./nextSteps.logic";

const NextStepsContext = createContext<ConversationNextSteps>(NO_NEXT_STEPS);

export function ForkNextStepsProvider(props: {
  readonly entries: ReadonlyArray<TimelineEntry>;
  readonly threadId: ThreadId | null;
  readonly children: ReactNode;
}) {
  return (
    <NextStepsFromKey stepsKey={nextStepsKey(props.entries, props.threadId)}>
      {props.children}
    </NextStepsFromKey>
  );
}

/** Its own component, so the compiler keeps the context value for as long as the key stays equal;
    beside nextStepsKey it would memoize both on the entries, which change with each delta. */
function NextStepsFromKey(props: { readonly stepsKey: string; readonly children: ReactNode }) {
  return (
    <NextStepsContext value={readNextStepsKey(props.stepsKey)}>{props.children}</NextStepsContext>
  );
}

/** The step sent from each offer, by its place: outside the cards, since the conversation list
    remounts its rows. */
const useSentSteps = create<{ readonly sent: Readonly<Record<string, number>> }>(() => ({
  sent: {},
}));

function ForkNextStepsCard(props: {
  readonly offerId: string;
  readonly steps: ForkNextSteps;
  readonly threadRef: ScopedThreadRef;
  readonly className: string;
}) {
  const { offerId, steps, threadRef } = props;
  const canSend = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const sent = useSentSteps((state) => state.sent[offerId] ?? null);
  const tellThread = useTellThread();
  const pick = async (index: number) => {
    // Read here, not from the render: two clicks can land before the first one draws.
    if (useSentSteps.getState().sent[offerId] !== undefined) return;
    useSentSteps.setState((state) => ({ sent: { ...state.sent, [offerId]: index } }));
    if (await tellThread(threadRef, steps[index]!.label)) return;
    useSentSteps.setState((state) => ({
      sent: Object.fromEntries(Object.entries(state.sent).filter(([id]) => id !== offerId)),
    }));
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
      steps={steps}
      sent={sent}
      disabled={!canSend}
      onPick={(index) => void pick(index)}
      className={props.className}
    />
  );
}

/** The conversation's own offer, under the reply that ends its turn; lined up with the composer,
    so it cancels the reply's inset. */
export function ForkReplyNextSteps(props: { readonly messageId: string }) {
  const { threadRef } = use(TimelineRowCtx);
  const { own } = use(NextStepsContext);
  if (own === null || own.messageId !== props.messageId || threadRef == null) return null;
  return (
    <ForkNextStepsCard
      offerId={own.id}
      steps={own.steps}
      threadRef={threadRef}
      className="-mx-1 mt-3"
    />
  );
}

/** The offer a thread's row here heads: its latest report's, while it is still open. Of a thread's
    report rows, only that report's (`reportKey`; null for a launch's row) heads it. */
export function useThreadNextSteps(
  thread: EnvironmentThreadShell | null,
  idle: boolean,
  reportKey: string | null,
): ForkNextStepsOffer | null {
  const { threads } = use(NextStepsContext);
  const latest = thread === null ? undefined : threads[thread.id];
  if (thread === null || latest === undefined) return null;
  if (reportKey !== null && reportKey !== latest.reportKey) return null;
  return isForkThreadOfferOpen(latest.offer, thread, idle) ? latest.offer : null;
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
      <ForkNextStepsCard
        offerId={props.offer.id}
        steps={props.offer.steps}
        threadRef={props.threadRef}
        className="w-full"
      />
    </div>
  );
}
