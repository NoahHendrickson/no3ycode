/**
 * Keeps an unanswered card in reach once the chat has moved on — see
 * `.fork/customizations.yaml#fork-next-steps`. A chip above the composer opens the cards themselves:
 * the conversation's open next steps and, in a project's chat, its threads' next steps, questions
 * and approvals. The cards in the chat stay where they are.
 */
import { useAtomValue } from "@effect/atom-react";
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
import { forkOfferDismissedTag, staleForkDismissedTags } from "@t3tools/shared/forkNextSteps";
import { Atom } from "effect/reactivity";
import { type ReactNode, useState } from "react";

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
const NOTHING_ATOM = Atom.make<ReadonlyArray<ForkWaitingItem>>([]);

/** Puts an offer away for good, on every device; its toast takes that back. */
function useDismissOffer(): (threadRef: ScopedThreadRef, offer: ForkNextStepsOffer) => void {
  const setTag = useOrchestrationCommand(threadEnvironment.setTag);
  return ({ environmentId, threadId }, offer) => {
    const tag = (name: string, tagged: boolean) =>
      setTag({ environmentId, input: { threadId, tag: name, tagged } });
    const dismissed = forkOfferDismissedTag(offer.id);
    void tag(dismissed, true).then((result) => {
      if (result._tag !== "Success") return;
      for (const stale of staleForkDismissedTags(
        readThreadShell({ environmentId, threadId })?.source.tags,
      )) {
        void tag(stale, false);
      }
      const toast = toastManager.add({
        /* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
        title: "Next steps dismissed",
        actionProps: {
          children: "Undo",
          /* oxlint-enable t3code/no-untranslated-copy */
          onClick: () => {
            toastManager.close(toast);
            void tag(dismissed, false);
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

/** The chip, or the open card, for what waits in `threadRef`'s conversation. There is neither while
    the chat's latest turn (`runs`) ends with everything that waits. */
export function useForkWaiting(
  threadRef: ScopedThreadRef | null,
  runs: ThreadStructure["runs"],
  host: ForkThreadHost | null,
): { readonly chip: ReactNode; readonly card: ReactNode } {
  const items = useAtomValue(threadRef === null ? NOTHING_ATOM : waitingAtom(threadRef));
  // What waited when the owner opened the card, which stays open until all of that is dealt with.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const latest = runs.findLast((run) => run.startedAt !== null);
  if (threadRef === null || items.length === 0 || latest === undefined) {
    return { chip: null, card: null };
  }
  const label = forkWaitingLabel(items);
  if (!items.some((item) => opened.has(item.id))) {
    const atEnd = { runId: latest.id, userMessageId: latest.userMessageId };
    return {
      chip: items.every((item) => forkWaitingAtEnd(item, atEnd)) ? null : (
        <ForkWaitingChipView
          label={label}
          onOpen={() => setOpened(new Set(items.map((item) => item.id)))}
        />
      ),
      card: null,
    };
  }
  const onMinimize = () => setOpened(new Set());
  const several = items.length > 1;
  return {
    chip: null,
    card: (
      <ForkThreadHostContext value={host}>
        <ForkWaitingCardView several={several ? { label, onMinimize } : null}>
          {items.map((item) => (
            <WaitingSection
              key={item.id}
              item={item}
              hostRef={threadRef}
              onMinimize={several ? undefined : onMinimize}
            />
          ))}
        </ForkWaitingCardView>
      </ForkThreadHostContext>
    ),
  };
}
