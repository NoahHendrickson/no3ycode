/**
 * A project chat's merge cards and strips on the phone, read live — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. client-runtime forkTimelineCards places
 * them, as it does on the Mac; this reads the phone's thread rows for it.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import {
  shownReadyCardLink,
  threadRowLiveState,
  threadRowTurnOf,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import {
  createForkTimelineCardAtoms,
  forkPlacesKey,
  forkThreadRowItems,
} from "@t3tools/client-runtime/fork-timeline-cards";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { createContext, createElement, type ReactNode, use } from "react";

import type { ThreadFeedRow } from "../src/features/threads/pending-thread-feed";
import { environmentThreadShells } from "../src/state/threads";
import type { No3yThreadRow } from "./no3yThreadRows";

/** PRs whose ready-to-merge card has shown, so a remounted row (or a card) keeps it. */
export const readyCardsShown = new Set<string>();

const { cardsAtom, mergedThreadsAtom } = createForkTimelineCardAtoms(
  environmentThreadShells.quietThreadShellAtom,
  readyCardsShown,
);

export const threadLiveState = (thread: EnvironmentThreadShell) =>
  threadRowLiveState(thread, threadRowTurnOf(resolveThreadListStatus(thread)));

/** The thread a row stands for; null for a question's row, which only ever draws that row. */
export function no3yThreadRowRef(row: No3yThreadRow): ScopedThreadRef | null {
  return "thread" in row && row.offers
    ? scopeThreadRef(row.thread.environmentId, row.thread.threadId)
    : null;
}

/** Every launched thread's row in the feed, as forkPlacesKey's one string. */
function no3yPlacesKey(feed: ReadonlyArray<ThreadFeedRow>): string {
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

/** Gives the feed's row lists its thread rows' places. */
export function withNo3yThreadPlaces(
  feed: ReadonlyArray<ThreadFeedRow>,
  children: ReactNode,
): ReactNode {
  return createElement(PlacesKeyContext, { value: no3yPlacesKey(feed) }, children);
}

// Which of these threads (`kind`, tab, scoped key) draw something though their reply links them:
// a launched one its ready-to-merge card, any its next steps.
const drawnLinkedAtom = Atom.family((lines: string) =>
  Atom.make((get) =>
    lines
      .split("\n")
      .filter((line) => {
        const [kind, key = ""] = line.split("\t");
        const ref = parseScopedThreadKey(key);
        const shell = ref === null ? null : get(environmentThreadShells.quietThreadShellAtom(ref));
        if (shell === null) return false;
        return (
          shell.source.forkNextSteps !== undefined ||
          (kind === "launch" &&
            shownReadyCardLink(threadLiveState(shell), readyCardsShown) !== null)
        );
      })
      .join("\n"),
  ),
);
const NONE_DRAWN = Atom.make("");

const linkedLine = (row: No3yThreadRow) => {
  const ref = no3yThreadRowRef(row);
  return ref === null || !("linked" in row) ? null : `${row.kind}\t${scopedThreadKey(ref)}`;
};

/** What a reply's thread rows (or a turn's, standing) draw, in the feed entry `listId`. A thread
    its reply links draws no row there: the link stands for it. */
export function useNo3yThreadRowItems(listId: string, rows: ReadonlyArray<No3yThreadRow>) {
  const cards = useAtomValue(cardsAtom({ placesKey: use(PlacesKeyContext), inline: false }, null));
  const merged = useAtomValue(
    mergedThreadsAtom(rows.flatMap((row) => no3yThreadRowRef(row) ?? [])),
  );
  const linked = rows.flatMap((row) => linkedLine(row) ?? []);
  const drawn = useAtomValue(
    linked.length === 0 ? NONE_DRAWN : drawnLinkedAtom(linked.join("\n")),
  ).split("\n");
  return forkThreadRowItems(listId, rows, cards, merged, no3yThreadRowRef).filter((item) => {
    const line = item.kind === "row" ? linkedLine(item.row) : null;
    return line === null || drawn.includes(line);
  });
}
