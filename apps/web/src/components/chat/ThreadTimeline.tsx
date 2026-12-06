import type { ScopedThreadRef } from "@t3tools/contracts";
import { type ComponentProps, useLayoutEffect } from "react";
import { useIncrementalTimelineEntries } from "../../hooks/useIncrementalTimelineEntries";
import type { TimelineEntriesInput, TimelineEntry } from "../../session-logic";
import { useTimelineVisibleTurnItems } from "../../state/entities";
import {
  peekRememberedThreadTimeline,
  rememberReadyThreadTimeline,
  resolveThreadSwitchTimeline,
  timelineHasEphemeralPreviewUrls,
} from "../ChatView.logic";
import { MessagesTimeline } from "./MessagesTimeline";
/* fork:begin fork-thread-launch-cards — see .fork/customizations.yaml#fork-thread-launch-cards */
import {
  ForkLaunchedThreadIdsContext,
  type ForkThreadHost,
} from "../../custom/threadLaunchCards/forkThreadHost";
import { ForkThreadHostProvider } from "../../custom/threadLaunchCards/ForkThreadHostProvider";
import { forkLaunchedThreadIds } from "../../custom/threadLaunchCards/threadLaunch.logic";
/* fork:end fork-thread-launch-cards */
/* fork:begin fork-next-steps — see .fork/customizations.yaml#fork-next-steps */
import { ForkNextStepsProvider } from "../../custom/nextSteps/ForkNextSteps";
/* fork:end fork-next-steps */

/**
 * The timeline with the streamed text. ChatView reads the thread through its quiet
 * atoms, which hold through text deltas; this reads the live turn items, so a
 * reasoning delta re-renders the timeline without re-rendering ChatView. Streamed
 * assistant text reaches only its own row, through useAssistantMessageText.
 */
export function ThreadTimeline({
  threadDetailRef,
  entriesInput,
  draftEntries,
  activeThreadKey,
  syncing,
  detailLoading,
  /* fork:begin fork-thread-launch-cards — see .fork/customizations.yaml#fork-thread-launch-cards */
  forkThreadHost = null,
  /* fork:end fork-thread-launch-cards */
  ...timelineProps
}: Omit<ComponentProps<typeof MessagesTimeline>, "timelineEntries"> & {
  /** Null until the thread's detail may load; see resolveThreadDetailRef. */
  threadDetailRef: ScopedThreadRef | null;
  entriesInput: Omit<TimelineEntriesInput, "visibleTurnItems">;
  /** A local draft's optimistic rows; null for a server thread. */
  draftEntries: ReadonlyArray<TimelineEntry> | null;
  activeThreadKey: string | null;
  syncing: boolean;
  detailLoading: boolean;
  /* fork:begin fork-thread-launch-cards — see .fork/customizations.yaml#fork-thread-launch-cards */
  /** How the conversation hosts the threads its rows name (a sprint); none by default. */
  forkThreadHost?: ForkThreadHost | null;
  /* fork:end fork-thread-launch-cards */
}) {
  const visibleTurnItems = useTimelineVisibleTurnItems(threadDetailRef);
  const serverEntries = useIncrementalTimelineEntries(activeThreadKey, {
    ...entriesInput,
    visibleTurnItems,
    /* fork:begin fork-thread-launch-cards — see .fork/customizations.yaml#fork-thread-launch-cards */
    forkLaunchesOnlyStarted: forkThreadHost !== null,
    /* fork:end fork-thread-launch-cards */
  });
  const entries = draftEntries ?? serverEntries;
  const displayedEntries = resolveThreadSwitchTimeline({
    loading: entries.length === 0 && syncing,
    activeThreadKey,
    nextEntries: entries,
    rememberedForActive: peekRememberedThreadTimeline<typeof entries>(activeThreadKey),
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stores the committed ready timeline in the module-level cache used during thread switches
  useLayoutEffect(() => {
    if (detailLoading || entries.length === 0 || timelineHasEphemeralPreviewUrls(entries)) {
      return;
    }
    rememberReadyThreadTimeline({ threadKey: activeThreadKey, entries });
  }, [activeThreadKey, detailLoading, entries]);
  return (
    /* fork:begin fork-thread-launch-cards — see .fork/customizations.yaml#fork-thread-launch-cards */
    <ForkThreadHostProvider host={forkThreadHost}>
      <ForkLaunchedThreadIdsContext value={forkLaunchedThreadIds(displayedEntries)}>
        {/* fork:end fork-thread-launch-cards */}
        {/* fork:begin fork-next-steps — see .fork/customizations.yaml#fork-next-steps */}
        <ForkNextStepsProvider
          entries={displayedEntries}
          threadId={threadDetailRef?.threadId ?? null}
        >
          {/* fork:end fork-next-steps */}
          <MessagesTimeline
            {...timelineProps}
            syncing={syncing}
            timelineEntries={displayedEntries}
          />
          {/* fork:begin fork-next-steps — see .fork/customizations.yaml#fork-next-steps */}
        </ForkNextStepsProvider>
        {/* fork:end fork-next-steps */}
        {/* fork:begin fork-thread-launch-cards — see .fork/customizations.yaml#fork-thread-launch-cards */}
      </ForkLaunchedThreadIdsContext>
    </ForkThreadHostProvider>
    /* fork:end fork-thread-launch-cards */
  );
}
