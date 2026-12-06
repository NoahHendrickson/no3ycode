/**
 * A project chat's merge cards and strips on the phone, read live — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. client-runtime forkTimelineCards places
 * them, as it does on the Mac; this reads the phone's thread rows for it.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  createForkTimelineCardAtoms,
  forkPlacesKey,
  forkThreadRowItems,
} from "@t3tools/client-runtime/fork-timeline-cards";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { createContext, createElement, type ReactNode, use } from "react";

import type { ThreadFeedRow } from "../src/features/threads/pending-thread-feed";
import { environmentThreadShells } from "../src/state/threads";
import type { No3yThreadRow } from "./no3yThreadRows";

/** PRs whose ready-to-merge card has shown, so a remounted row (or a card) keeps it. */
export const readyCardsShown = new Set<string>();

const { cardsAtom, rowThreadsAtom } = createForkTimelineCardAtoms(
  environmentThreadShells.quietThreadShellAtom,
  readyCardsShown,
);

/** The thread a row stands for; null for a question's row, which only ever draws that row. */
export function no3yThreadRowRef(row: No3yThreadRow): ScopedThreadRef | null {
  return "thread" in row && row.offers
    ? scopeThreadRef(row.thread.environmentId, row.thread.threadId)
    : null;
}

/** Every launched thread's row in the feed, as forkPlacesKey's one string. */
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
        asks: [],
      };
    }),
  );
}

const PlacesKeyContext = createContext("");

/** Gives the feed's row lists its thread rows' places (no3yPlacesKey). */
export function withNo3yThreadPlaces(placesKey: string, children: ReactNode): ReactNode {
  return createElement(PlacesKeyContext, { value: placesKey }, children);
}

/** What a reply's thread rows (or a turn's, standing) draw, in the feed entry `listId`. */
export function useNo3yThreadRowItems(listId: string, rows: ReadonlyArray<No3yThreadRow>) {
  const cards = useAtomValue(cardsAtom({ placesKey: use(PlacesKeyContext), inline: false }, null));
  const threads = useAtomValue(rowThreadsAtom(rows.flatMap((row) => no3yThreadRowRef(row) ?? [])));
  return forkThreadRowItems(listId, rows, cards, threads, no3yThreadRowRef);
}
