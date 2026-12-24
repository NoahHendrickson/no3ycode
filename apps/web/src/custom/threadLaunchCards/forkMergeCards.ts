/**
 * The web timeline's merge and "needs you" cards, read live — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. client-runtime forkTimelineCards places
 * them; this reads the timeline's rows for it and holds them while the owner answers a question.
 */
import { useAtomValue } from "@effect/atom-react";
import { createForkCardVisibilityAtoms } from "@t3tools/client-runtime/fork-card-visibility";
import {
  createForkTimelineCardAtoms,
  type ForkHeldCards,
  type ForkPlaceList,
  forkPlacesKey,
  type ForkRowThread,
  type ForkTimelineCards,
  type ForkTimelinePlaces,
} from "@t3tools/client-runtime/fork-timeline-cards";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ForkNextStepsOffer } from "@t3tools/contracts/orchestrationV2";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { use, useSyncExternalStore } from "react";

import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { environmentThreadShells } from "~/state/threads";

import { forkWorkReportOfWorkEntry } from "../forkWorkReports";
import { useForkThreadHost } from "./forkThreadHost";
import { readyCardsShown } from "./mergeRequests";
import { type ForkThreadRow, forkThreadRowRef, launchThreadRef } from "./threadLaunch.logic";

/** Every launched thread's row in the timeline, every request report's, where its card is drawn, and
    every turn's last: a "needs you" card can stand there. */
export function forkMergeCardPlacesKey(
  rows: ReadonlyArray<MessagesTimelineRow>,
  activeEnvironmentId: EnvironmentId,
): string {
  return forkPlacesKey(
    rows.map((row): ForkPlaceList => {
      const items =
        row.kind === "fork-thread-launch"
          ? row.launches
          : row.kind === "message"
            ? (row.forkThreadRows ?? [])
            : [];
      return {
        id: row.id,
        rows: items.flatMap((item) => {
          if (item.kind !== "launch" || item.mergeOnly === true) return [];
          const ref = launchThreadRef(item.launch, activeEnvironmentId);
          return ref === null ? [] : [{ id: item.id, ref }];
        }),
        asks:
          row.kind !== "work"
            ? []
            : row.groupedEntries.flatMap((entry) => {
                const report = forkWorkReportOfWorkEntry(entry);
                if (report?.requestKind == null || report.threadId === null) return [];
                return [{ threadId: report.threadId, key: report.key, kind: report.requestKind }];
              }),
        // The rows that draw ForkReplyNextSteps.
        offersOf:
          row.kind === "assistant-meta" || (row.kind === "message" && row.showAssistantMeta)
            ? row.message.runId
            : null,
      };
    }),
  );
}

/** What a project lead's chat still shows, for everything that draws its cards. */
export const forkCardVisibility = createForkCardVisibilityAtoms(
  environmentThreadShells.quietThreadShellAtom,
);

const { cardsAtom, rowThreadsAtom } = createForkTimelineCardAtoms(
  environmentThreadShells.quietThreadShellAtom,
  readyCardsShown,
  forkCardVisibility,
);

/** The cards a timeline shows now, as a hold begins. */
export function readForkTimelineCards(places: ForkTimelinePlaces): ForkHeldCards {
  return { needsYou: appAtomRegistry.get(cardsAtom(places, null)).needsYou, atMs: Date.now() };
}

/** Whether the conversation around still shows an open question asked at `since`: a project lead's
    hides it after a day, though not while the owner answers one. */
export function useForkQuestionShown(id: string, since: string | null): boolean {
  const { forkAnsweringHold: hold } = use(TimelineRowCtx);
  const heldAtMs = useSyncExternalStore(hold.subscribe, () => hold.held()?.atMs ?? null);
  const host = useForkThreadHost()?.hostRef ?? null;
  return useAtomValue(forkCardVisibility.cardShownAtom(host, { id, since }, heldAtMs));
}

/** The next steps `threadRef` offers that the conversation around still shows, newest first. */
export function useForkOffersShown(threadRef: ScopedThreadRef): ReadonlyArray<ForkNextStepsOffer> {
  return useAtomValue(
    forkCardVisibility.offersAtom(useForkThreadHost()?.hostRef ?? null, threadRef),
  );
}

/** The merge cards and the "needs you" card of the timeline around, the latter kept as it was
    while the owner answers a question. */
export function useForkTimelineCards(): ForkTimelineCards {
  const { forkMergeCardPlacesKey: placesKey, forkAnsweringHold: hold } = use(TimelineRowCtx);
  const host = useForkThreadHost()?.hostRef ?? null;
  const held = useSyncExternalStore(hold.subscribe, hold.held);
  return useAtomValue(cardsAtom({ placesKey, host }, held));
}

/** These rows' threads, as far as how they draw goes. */
export function useForkRowThreads(
  rows: ReadonlyArray<ForkThreadRow>,
  activeEnvironmentId: EnvironmentId,
): ReadonlyArray<ForkRowThread> {
  const refs = rows.flatMap((row) => forkThreadRowRef(row, activeEnvironmentId) ?? []);
  return useAtomValue(rowThreadsAtom(refs, useForkThreadHost()?.hostRef ?? null));
}
