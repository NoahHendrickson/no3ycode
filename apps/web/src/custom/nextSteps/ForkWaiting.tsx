/**
 * Keeps an unanswered card in reach once the chat has moved on — see
 * `.fork/customizations.yaml#fork-next-steps`. A chip above the composer opens the cards themselves:
 * the conversation's open next steps and, in a project's chat, its threads' next steps, questions
 * and approvals. The cards in the chat stay where they are.
 */
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { dismissForkOffer } from "@t3tools/client-runtime/fork-next-steps";
import {
  createForkWaitingAtom,
  forkWaitingAtEnd,
  type ForkWaitingItem,
  forkWaitingLabel,
} from "@t3tools/client-runtime/fork-waiting";
import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import {
  AuthOrchestrationOperateScope,
  type ForkNextStepsOffer,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { toastManager } from "~/components/ui/toast";
import { useClientSettings } from "~/hooks/useSettings";
import { readThreadShell, useQuietThreadShell } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { environmentThreadShells, threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { formatDayAwareTimestamp } from "~/timestampFormat";

import { useOpenThreadBeside } from "../threadLaunchCards/ForkThreadLaunchCards";
import { ThreadApproval, ThreadQuestion } from "../threadLaunchCards/ForkThreadRequestCard";
import { type ForkThreadHost, ForkThreadHostContext } from "../threadLaunchCards/forkThreadHost";
import { ForkNextStepsCard } from "./ForkNextSteps";
import {
  FORK_WAITING_STEPS_CLASS,
  ForkWaitingCardView,
  ForkWaitingChipView,
  ForkWaitingSectionView,
} from "./ForkWaitingView";

const waitingAtom = createForkWaitingAtom(environmentThreadShells);
/** What waited when the owner opened a conversation's card, which stays open until all of that is
    dealt with. */
const openedAtoms = Atom.family((threadKey: string) =>
  Atom.make<ReadonlySet<string>>(new Set<string>()).pipe(
    Atom.withLabel(`fork-waiting:opened:${threadKey}`),
  ),
);

function useDismissOffer(): (threadRef: ScopedThreadRef, offer: ForkNextStepsOffer) => void {
  const setTag = useOrchestrationCommand(threadEnvironment.setTag);
  return ({ environmentId, threadId }, offer) => {
    void dismissForkOffer(offer.id, {
      setTag: async (tag, tagged) =>
        (await setTag({ environmentId, input: { threadId, tag, tagged } }))._tag === "Success",
      readTags: () => readThreadShell({ environmentId, threadId })?.source.tags,
    }).then((undo) => {
      if (undo === null) return;
      const toast = toastManager.add({
        /* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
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

/** What waits in a conversation, and whether its card is open. */
function useForkWaiting(threadRef: ScopedThreadRef) {
  const items = useAtomValue(waitingAtom(threadRef));
  const openedAtom = openedAtoms(scopedThreadKey(threadRef));
  const opened = useAtomValue(openedAtom);
  const setOpened = useAtomSet(openedAtom);
  return {
    items,
    open: items.some((item) => opened.has(item.id)),
    onOpen: () => setOpened(new Set(items.map((item) => item.id))),
    onMinimize: () => setOpened(new Set<string>()),
  };
}

/** Opens the card, once the chat no longer ends with what waits. */
export function ForkWaitingChip(props: {
  readonly threadRef: ScopedThreadRef;
  readonly runs: ThreadStructure["runs"];
}) {
  const { items, open, onOpen } = useForkWaiting(props.threadRef);
  if (open || forkWaitingAtEnd(items, props.runs)) return null;
  return <ForkWaitingChipView label={forkWaitingLabel(items)} onOpen={onOpen} />;
}

/** The open card, above the composer. */
export function ForkWaitingCard(props: {
  readonly threadRef: ScopedThreadRef;
  readonly host: ForkThreadHost | null;
}) {
  const { items, open, onMinimize } = useForkWaiting(props.threadRef);
  if (!open) return null;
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
