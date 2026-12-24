/**
 * Keeps an unanswered card in reach once the chat has moved on — see
 * `.fork/customizations.yaml#fork-next-steps`. A chip above the composer opens the cards themselves:
 * the conversation's open next steps and, in a project's chat, its threads' next steps, questions
 * and approvals. The cards in the chat stay where they are.
 */
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import {
  createForkWaitingAtom,
  forkWaitingAtEnd,
  type ForkWaitingItem,
  forkWaitingLabel,
} from "@t3tools/client-runtime/fork-waiting";
import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { useClientSettings } from "~/hooks/useSettings";
import { useQuietThreadShell } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { environmentThreadShells } from "~/state/threads";
import { formatDayAwareTimestamp } from "~/timestampFormat";

import { useOpenThreadBeside } from "../threadLaunchCards/ForkThreadLaunchCards";
import { ThreadApproval, ThreadQuestion } from "../threadLaunchCards/ForkThreadRequestCard";
import { type ForkThreadHost, ForkThreadHostContext } from "../threadLaunchCards/forkThreadHost";
import { forkCardVisibility } from "../threadLaunchCards/forkMergeCards";
import { ForkNextStepsCard, useDismissOffer } from "./ForkNextSteps";
import {
  FORK_WAITING_STEPS_CLASS,
  ForkWaitingCardView,
  ForkWaitingChipView,
  ForkWaitingSectionView,
} from "./ForkWaitingView";

const waitingAtom = createForkWaitingAtom(environmentThreadShells, forkCardVisibility);

/** Where an item comes from: its thread, or the time its own conversation offered it. */
function useWaitingTitle(item: ForkWaitingItem): string {
  const thread = useQuietThreadShell(item.threadRef);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  if (!item.own) return thread?.title ?? "";
  /* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
  return item.since === null
    ? "Still open"
    : `Still open from ${formatDayAwareTimestamp(item.since, timestampFormat)}`;
  /* oxlint-enable t3code/no-untranslated-copy */
}

function WaitingSection(props: {
  readonly item: ForkWaitingItem;
  readonly hostRef: ScopedThreadRef;
  readonly onMinimize: (() => void) | undefined;
}) {
  const { item, hostRef } = props;
  const thread = useQuietThreadShell(item.threadRef);
  const title = useWaitingTitle(item);
  const openThread = useOpenThreadBeside(hostRef, item.threadRef);
  const canDismiss = useEnvironmentScope(
    item.threadRef.environmentId,
    AuthOrchestrationOperateScope,
  );
  const dismiss = useDismissOffer();
  return (
    <ForkWaitingSectionView
      title={title}
      onOpenThread={item.own ? undefined : openThread}
      onDismiss={
        item.kind === "offer" && canDismiss ? () => dismiss(item.threadRef, item.offer) : undefined
      }
      onMinimize={props.onMinimize}
    >
      {item.kind === "offer" ? (
        <ForkNextStepsCard
          offer={item.offer}
          threadRef={item.threadRef}
          dismissible={false}
          className={FORK_WAITING_STEPS_CLASS}
        />
      ) : thread === null ? null : item.kind === "question" ? (
        <ThreadQuestion thread={thread} hostRef={hostRef} requestId={item.requestId} inStack />
      ) : (
        <ThreadApproval thread={thread} requestId={item.requestId} inStack />
      )}
    </ForkWaitingSectionView>
  );
}

/** Opens the card, once the chat no longer ends with what waits. */
export function ForkWaitingChip(props: {
  readonly threadRef: ScopedThreadRef;
  readonly runs: ThreadStructure["runs"];
}) {
  const { items, open } = useAtomValue(waitingAtom(props.threadRef));
  const setOpen = useAtomSet(waitingAtom(props.threadRef));
  if (open || forkWaitingAtEnd(items, props.runs)) return null;
  return <ForkWaitingChipView label={forkWaitingLabel(items)} onOpen={() => setOpen(true)} />;
}

/** The open card, above the composer. */
export function ForkWaitingCard(props: {
  readonly threadRef: ScopedThreadRef;
  readonly host: ForkThreadHost | null;
}) {
  const { items, open } = useAtomValue(waitingAtom(props.threadRef));
  const setOpen = useAtomSet(waitingAtom(props.threadRef));
  if (!open) return null;
  const onMinimize = () => setOpen(false);
  const several = items.length > 1;
  return (
    <ForkThreadHostContext value={props.host}>
      <ForkWaitingCardView
        several={several ? { label: forkWaitingLabel(items), onMinimize } : null}
      >
        {items.map((item) => (
          <WaitingSection
            key={item.id}
            item={item}
            hostRef={props.threadRef}
            onMinimize={several ? undefined : onMinimize}
          />
        ))}
      </ForkWaitingCardView>
    </ForkThreadHostContext>
  );
}
