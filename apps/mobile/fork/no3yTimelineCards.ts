/**
 * A project chat's merge and "needs you" cards and strips on the phone, read live — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. client-runtime forkTimelineCards places
 * them, as it does on the Mac; this reads the phone's thread rows for it.
 */
import { useAtomValue } from "@effect/atom-react";
import type { LegendListRef } from "@legendapp/list/react-native";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  createForkTimelineCardAtoms,
  type ForkHeldCards,
  forkPlacesKey,
  forkThreadRowItems,
} from "@t3tools/client-runtime/fork-timeline-cards";
import type { EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { createContext, createElement, type ReactNode, type RefObject, use } from "react";
import type { SharedValue } from "react-native-reanimated";

import type { ThreadFeedRow } from "../src/features/threads/pending-thread-feed";
import { appAtomRegistry } from "../src/state/atom-registry";
import { environmentThreadShells } from "../src/state/threads";
import { type No3yAnswering, no3yAnswering } from "./no3yAnsweringHold";
import type { No3yHostKind } from "./no3yHostSheet";
import type { No3yThreadRow } from "./no3yThreadRows";

/** PRs whose ready-to-merge card has shown, so a remounted row (or a card) keeps it. */
export const readyCardsShown = new Set<string>();

const { cardsAtom, rowThreadsAtom } = createForkTimelineCardAtoms(
  environmentThreadShells.quietThreadShellAtom,
  readyCardsShown,
);

/** The thread a row stands for; null for a report whose thread is unknown. */
function no3yThreadRowRef(row: No3yThreadRow): ScopedThreadRef | null {
  return "thread" in row ? scopeThreadRef(row.thread.environmentId, row.thread.threadId) : null;
}

/** Every launched thread's row and every question and approval in the feed, as forkPlacesKey's one
    string. */
export function no3yPlacesKey(feed: ReadonlyArray<ThreadFeedRow>): string {
  return forkPlacesKey(
    feed.map((entry) => {
      const rows =
        entry.type === "no3y-thread-rows"
          ? entry.rows
          : "no3yThreadRows" in entry
            ? (entry.no3yThreadRows ?? [])
            : [];
      return {
        id: entry.id,
        rows: rows.flatMap((row) => {
          const ref = no3yThreadRowRef(row);
          if (ref === null || row.kind !== "launch" || row.mergeOnly === true) return [];
          return [{ id: row.id, ref }];
        }),
        asks:
          entry.type === "no3y-thread-rows" && entry.request !== undefined
            ? [
                {
                  threadId: entry.request.thread.threadId,
                  key: entry.request.reportKey,
                  kind: entry.request.kind,
                },
              ]
            : [],
      };
    }),
  );
}

/** The host whose feed this is, for the cards answered in it. */
export interface No3yFeedHost {
  readonly kind: No3yHostKind;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly listRef: RefObject<LegendListRef | null>;
  /** How much of the feed the composer covers. */
  readonly composerInset: SharedValue<number>;
}

/** A hook, not an object built in the feed: handing a plain call the list's ref there makes React
    Compiler rebuild the list's props each render, and the list then loses the keyboard's inset. */
export function useNo3yFeedHost(
  kind: No3yHostKind | null,
  environmentId: EnvironmentId,
  threadId: ThreadId,
  listRef: RefObject<LegendListRef | null>,
  composerInset: SharedValue<number>,
): No3yFeedHost | null {
  return kind === null ? null : { kind, environmentId, threadId, listRef, composerInset };
}

const PlacesKeyContext = createContext("");
const HeldCardsContext = createContext<ForkHeldCards | null>(null);
const FeedHostContext = createContext<No3yFeedHost | null>(null);

/** Gives the feed's cards its thread rows' places (no3yPlacesKey), its host, and what they keep while the owner
    answers one. A thread that hosts nothing has no such rows. */
export function withNo3yThreadPlaces(
  placesKey: string,
  host: No3yFeedHost | null,
  held: ForkHeldCards | null,
  children: ReactNode,
): ReactNode {
  return createElement(
    FeedHostContext,
    { value: host },
    createElement(
      HeldCardsContext,
      { value: held },
      createElement(PlacesKeyContext, { value: placesKey }, children),
    ),
  );
}

/** The feed's cards, live but for what a hold keeps. */
export function useNo3yTimelineCards() {
  return useAtomValue(
    cardsAtom({ placesKey: use(PlacesKeyContext), inline: true }, use(HeldCardsContext)),
  );
}

/** What a card in the feed row `rowId` needs to be answered: the host, and its hold. */
export function useNo3yAnswering(rowId: string): {
  readonly host: No3yFeedHost | null;
  readonly answering: No3yAnswering | null;
} {
  const host = use(FeedHostContext);
  const placesKey = use(PlacesKeyContext);
  return {
    host,
    answering:
      host === null
        ? null
        : no3yAnswering(host.listRef, rowId, () =>
            appAtomRegistry.get(cardsAtom({ placesKey, inline: true }, null)),
          ),
  };
}

/** What a reply's thread rows (or a turn's, standing) draw, in the feed entry `listId`. */
export function useNo3yThreadRowItems(listId: string, rows: ReadonlyArray<No3yThreadRow>) {
  const threads = useAtomValue(rowThreadsAtom(rows.flatMap((row) => no3yThreadRowRef(row) ?? [])));
  return forkThreadRowItems(listId, rows, useNo3yTimelineCards(), threads, no3yThreadRowRef);
}
