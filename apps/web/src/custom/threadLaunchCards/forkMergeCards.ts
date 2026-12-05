/**
 * A conversation's merge cards, read live — see `.fork/customizations.yaml#fork-thread-launch-cards`.
 * client-runtime forkMergeCards decides them from the launched threads' shells; this places each
 * card under the latest reply that holds one of its threads' rows, where those rows give way to it.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type ForkMergeCardThread,
  type ForkMergeStage,
  forkMergeCards,
} from "@t3tools/client-runtime/fork-merge-cards";
import { resolveThreadOwnedCurrentPullRequestLink } from "@t3tools/client-runtime/fork-owned-pull-requests";
import {
  readyCardLink,
  threadRowLiveState,
  threadRowTurnOf,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import {
  EnvironmentId,
  type ScopedThreadRef,
  ThreadId,
  type ThreadPullRequestLink,
} from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";

import { resolveSidebarThreadStatus } from "~/components/Sidebar.logic";
import { environmentThreadShells } from "~/state/threads";

/** PRs whose ready-to-merge card has shown, so a remounted row (or a card) keeps it. */
export const readyCardsShown = new Set<string>();

export interface ForkMergeCardLine {
  readonly threadRef: ScopedThreadRef;
  /** The PR the line is about: the thread's own, or the one its ready card holds. */
  readonly link: ThreadPullRequestLink;
  readonly stage: ForkMergeStage;
}

export interface PlacedForkMergeCard {
  readonly kind: "queue" | "ready";
  readonly base: string | null;
  readonly lines: ReadonlyArray<ForkMergeCardLine>;
  /** The thread row the card stands in for, under the latest reply holding one of its rows. */
  readonly anchorKey: string;
}

export interface ForkMergeCards {
  /** Each card by the thread key of every row it stands for. */
  readonly byThreadKey: ReadonlyMap<string, PlacedForkMergeCard>;
}

const NO_MERGE_CARDS: ForkMergeCards = { byThreadKey: new Map() };

/** The cards forkMergeCards finds among the threads whose rows `places` lists (a thread not
    loaded yet is null), each under the latest row list holding one of its threads, and there in
    place of the first of them. */
export function placeForkMergeCards(
  places: ReadonlyArray<{ readonly ref: ScopedThreadRef; readonly list: number }>,
  threads: ReadonlyArray<ForkMergeCardThread | null>,
): ForkMergeCards {
  const known = threads.flatMap((thread, index) => (thread === null ? [] : [index]));
  const byThreadKey = new Map<string, PlacedForkMergeCard>();
  for (const card of forkMergeCards(known.map((index) => threads[index]!))) {
    const members = card.lines.map((line) => known[line.thread]!);
    const anchor = members.reduce((best, member) =>
      places[member]!.list > places[best]!.list ||
      (places[member]!.list === places[best]!.list && member < best)
        ? member
        : best,
    );
    const placed: PlacedForkMergeCard = {
      kind: card.kind,
      base: card.base,
      anchorKey: scopedThreadKey(places[anchor]!.ref),
      lines: card.lines.map((line, index) => {
        const thread = threads[members[index]!]!;
        return {
          threadRef: places[members[index]!]!.ref,
          link: (card.kind === "queue" ? thread.own : thread.readyCard)!,
          stage: line.stage,
        };
      }),
    };
    for (const member of members) byThreadKey.set(scopedThreadKey(places[member]!.ref), placed);
  }
  return byThreadKey.size === 0 ? NO_MERGE_CARDS : { byThreadKey };
}

const mergeCardsAtom = Atom.family((placesKey: string) => {
  const places = placesKey.split("\n").flatMap((line) => {
    const [environmentId, threadId, list] = line.split("\t");
    if (environmentId === undefined || threadId === undefined || list === undefined) return [];
    return [
      {
        ref: scopeThreadRef(EnvironmentId.make(environmentId), ThreadId.make(threadId)),
        list: Number(list),
      },
    ];
  });
  let previous: { readonly signature: string; readonly value: ForkMergeCards } | null = null;
  return Atom.make((get) => {
    const shells = places.map(({ ref }) => get(environmentThreadShells.quietThreadShellAtom(ref)));
    const threads = shells.map((shell): ForkMergeCardThread | null => {
      if (shell === null) return null;
      const turn = threadRowTurnOf(resolveSidebarThreadStatus(shell));
      const live = threadRowLiveState(shell, turn);
      const parked = turn.waiting && shell.runtime?.status === "idle";
      return {
        pullRequests: shell.pullRequests,
        branch: shell.branch,
        own: resolveThreadOwnedCurrentPullRequestLink(shell),
        readyCard: readyCardLink(live, readyCardsShown),
        busy: !(turn.settled || parked),
      };
    });
    const { byThreadKey } = placeForkMergeCards(places, threads);
    const signature = JSON.stringify(
      [...new Set(byThreadKey.values())].map((card) => ({
        ...card,
        lines: card.lines.map((line) => ({
          thread: scopedThreadKey(line.threadRef),
          url: line.link.url,
          state: line.link.snapshot?.state,
          checks: line.link.snapshot?.checksState,
          stage: line.stage,
        })),
      })),
    );
    if (previous?.signature === signature) return previous.value;
    const value = byThreadKey.size === 0 ? NO_MERGE_CARDS : { byThreadKey };
    previous = { signature, value };
    return value;
  }).pipe(Atom.withLabel("fork-merge-cards"));
});

/** The merge cards of the timeline whose launched rows `placesKey` lists (forkThreadRowPlacesKey). */
export function useForkMergeCards(placesKey: string): ForkMergeCards {
  return useAtomValue(placesKey === "" ? EMPTY_ATOM : mergeCardsAtom(placesKey));
}

const EMPTY_ATOM = Atom.make(NO_MERGE_CARDS);
