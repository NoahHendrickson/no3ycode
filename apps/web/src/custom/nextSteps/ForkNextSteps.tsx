/**
 * One-click next steps in a conversation — see `.fork/customizations.yaml#fork-next-steps`. The
 * agent's own offer sits under its reply; a thread's latest offer sits under that thread's row in its
 * project's chat. Both draw what the thread's shell has open. A click sends the step as the
 * owner's message to the agent that offered it.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  dismissForkOffer,
  FORK_STEP_UNCONFIRMED,
  forkPickedStepsAtom,
  sendForkNextStep,
} from "@t3tools/client-runtime/fork-next-steps";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ForkNextStepsOffer } from "@t3tools/contracts/orchestrationV2";
import type { RunId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { forkOffersOnShell } from "@t3tools/shared/forkNextSteps";
import { type ReactNode, use } from "react";

import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { toastManager } from "~/components/ui/toast";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { readThreadShell, useQuietThreadShell } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import { useTellThread } from "../useTellThread";
import { ForkNextStepsCardView } from "./ForkNextStepsCardView";

/** Puts an offer away, from its card in the chat or the one above the composer. */
export function useDismissOffer(): (threadRef: ScopedThreadRef, offer: ForkNextStepsOffer) => void {
  const setTag = useOrchestrationCommand(threadEnvironment.setTag);
  return ({ environmentId, threadId }, offer) => {
    void dismissForkOffer(offer.id, {
      setTag: async (tag, tagged) =>
        (await setTag({ environmentId, input: { threadId, tag, tagged } }))._tag === "Success",
      readTags: () => readThreadShell({ environmentId, threadId })?.source.tags,
    }).then((undo) => {
      /* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
      if (undo === null) {
        toastManager.add({
          type: "error",
          title: "Those steps may still be open",
          description: "Check your connection, then try again.",
        });
        return;
      }
      const toast = toastManager.add({
        title: "Next steps dismissed",
        actionProps: {
          children: "Undo",
          /* oxlint-enable t3code/no-untranslated-copy */
          onClick: () => {
            toastManager.close(toast);
            undo();
          },
        },
      });
    });
  };
}

export function ForkNextStepsCard(props: {
  readonly offer: ForkNextStepsOffer;
  readonly threadRef: ScopedThreadRef;
  readonly className: string;
  /** Off above the composer, where the section's header has the x. */
  readonly dismissible: boolean;
}) {
  const { offer, threadRef } = props;
  const canSend = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const picked = useAtomValue(forkPickedStepsAtom, (steps) => steps[offer.id]);
  const tellThread = useTellThread();
  const dismiss = useDismissOffer();
  const pick = async (index: number) => {
    const confirmed = await sendForkNextStep(appAtomRegistry, offer.id, index, () =>
      tellThread(threadRef, offer.steps[index]!.label),
    );
    if (!confirmed) toastManager.add({ type: "error", ...FORK_STEP_UNCONFIRMED });
  };
  return (
    <ForkNextStepsCardView
      // A new offer in the same place starts with nothing to confirm.
      key={offer.id}
      steps={offer.steps}
      picked={picked}
      disabled={!canSend}
      onPick={(index) => void pick(index)}
      onDismiss={props.dismissible ? () => dismiss(threadRef, offer) : undefined}
      className={props.className}
    />
  );
}

/** The conversation's own offer, under the last reply of the turn that made it, or under the tool
    calls that follow that reply. Lined up with the composer, so it cancels the reply's inset. */
export function ForkReplyNextSteps(props: { readonly runId: RunId | null }) {
  const threadRef = use(TimelineRowCtx).threadRef ?? null;
  const shell = useQuietThreadShell(threadRef);
  if (threadRef === null || shell === null) return null;
  const offer = forkOffersOnShell(shell.source).find(({ runId }) => runId === props.runId);
  if (offer === undefined) return null;
  return (
    <ForkNextStepsCard offer={offer} threadRef={threadRef} dismissible className="-mx-1 mt-3" />
  );
}

/** A thread's row over the steps it offers, its arm dropping onto the card. */
export function ForkThreadNextSteps(props: {
  readonly offer: ForkNextStepsOffer;
  readonly threadRef: ScopedThreadRef;
  /** The thread's row, arm down. */
  readonly row: ReactNode;
}) {
  return (
    <div>
      <div className="ps-4 pb-2">{props.row}</div>
      <ForkNextStepsCard
        offer={props.offer}
        threadRef={props.threadRef}
        dismissible
        className="w-full"
      />
    </div>
  );
}
