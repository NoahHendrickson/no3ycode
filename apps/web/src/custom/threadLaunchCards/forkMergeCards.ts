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
  shownReadyCardLink,
  threadRowLiveState,
  threadRowTurnOf,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import {
  EnvironmentId,
  type RunId,
  type ScopedThreadRef,
  ThreadId,
  type ThreadPullRequestKey,
} from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Equal } from "effect";
import { Atom } from "effect/reactivity";

import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { environmentThreadShells } from "~/state/threads";

import { readyCardsShown } from "./mergeRequests";
import { type ForkThreadRow, launchThreadRef } from "./threadLaunch.logic";

export interface ForkMergeCardLine {
  readonly threadRef: ScopedThreadRef;
  /** The PR the line is about; its thread's shell holds the live link. */
  readonly pr: ThreadPullRequestKey & { readonly url: string };
  readonly stage: ForkMergeStage;
  readonly latestRunId: RunId | null;
}

/** Plain data, compared by value, so the card changes only when what it says does. */
export interface PlacedForkMergeCard {
  readonly kind: "queue" | "ready";
  readonly base: string | null;
  readonly lines: ReadonlyArray<ForkMergeCardLine>;
  /** The row the card stands in for (its id): a row of one of its threads, under the latest
      reply holding one. */
  readonly anchorRowId: string;
}

/** Where a launched thread's row sits: its list counts the timeline's row lists in order. */
interface ForkThreadRowPlace {
  readonly ref: ScopedThreadRef;
  readonly list: number;
  readonly rowId: string;
}

/** Every launched thread's row in the timeline, as one string (written and read only here): the
    timeline hands it to every row list, and a string stays equal while no row moves, so the lists
    re-render only when one does rather than on every derive. */
export function forkMergeCardPlacesKey(
  rows: ReadonlyArray<MessagesTimelineRow>,
  activeEnvironmentId: EnvironmentId,
): string {
  const lines: string[] = [];
  let list = 0;
  for (const row of rows) {
    const items =
      row.kind === "fork-thread-launch"
        ? row.launches
        : row.kind === "message"
          ? (row.forkThreadRows ?? [])
          : [];
    let placed = false;
    for (const item of items) {
      const ref = item.kind === "launch" ? launchThreadRef(item.launch, activeEnvironmentId) : null;
      if (ref === null) continue;
      lines.push(`${ref.environmentId}\t${ref.threadId}\t${list}\t${item.id}`);
      placed = true;
    }
    if (placed) list += 1;
  }
  return lines.join("\n");
}

/** forkMergeCardPlacesKey read back, once per thread: its latest place, where its card goes. */
export function readForkThreadRowPlaces(placesKey: string): ReadonlyArray<ForkThreadRowPlace> {
  const byThread = new Map<string, ForkThreadRowPlace>();
  for (const line of placesKey.split("\n")) {
    const [environmentId, threadId, list, rowId] = line.split("\t");
    if (environmentId === undefined || threadId === undefined || rowId === undefined) continue;
    const ref = scopeThreadRef(EnvironmentId.make(environmentId), ThreadId.make(threadId));
    const key = scopedThreadKey(ref);
    byThread.delete(key);
    byThread.set(key, { ref, list: Number(list), rowId });
  }
  return [...byThread.values()];
}

/** The merge cards among the loaded threads, given in place order, each anchored at the first of
    its threads' rows in the latest row list that holds one. */
export function placeForkMergeCards<
  T extends ForkMergeCardThread & ForkThreadRowPlace & { readonly latestRunId: RunId | null },
>(threads: ReadonlyArray<T>): ReadonlyArray<PlacedForkMergeCard> {
  return forkMergeCards(threads).map((card) => {
    const members = card.lines.map((line) => line.thread);
    const anchor = threads.find(
      (thread) =>
        members.includes(thread) &&
        thread.list === Math.max(...members.map((member) => member.list)),
    )!;
    return {
      kind: card.kind,
      base: card.base,
      anchorRowId: anchor.rowId,
      lines: card.lines.map(({ thread, link, stage }) => ({
        threadRef: thread.ref,
        pr: { host: link.host, repository: link.repository, number: link.number, url: link.url },
        stage,
        latestRunId: thread.latestRunId,
      })),
    };
  });
}

/** A row list with its merge cards in: a carded thread's rows give way, and the card takes the
    place of its anchor row. */
export function substituteMergeCards(
  rows: ReadonlyArray<ForkThreadRow>,
  cards: ReadonlyArray<PlacedForkMergeCard>,
  activeEnvironmentId: EnvironmentId,
): ReadonlyArray<{ readonly row: ForkThreadRow; readonly card: PlacedForkMergeCard | null }> {
  const cardOf = new Map<string, PlacedForkMergeCard>();
  for (const card of cards) {
    for (const line of card.lines) cardOf.set(scopedThreadKey(line.threadRef), card);
  }
  return rows.flatMap((row): Array<{ row: ForkThreadRow; card: PlacedForkMergeCard | null }> => {
    const ref = row.kind === "launch" ? launchThreadRef(row.launch, activeEnvironmentId) : null;
    const card = ref === null ? undefined : cardOf.get(scopedThreadKey(ref));
    if (card === undefined) return [{ row, card: null }];
    return card.anchorRowId === row.id ? [{ row, card }] : [];
  });
}

const NO_MERGE_CARDS: ReadonlyArray<PlacedForkMergeCard> = [];

const mergeCardsAtom = Atom.family((placesKey: string) => {
  const places = readForkThreadRowPlaces(placesKey);
  return Atom.make((get) =>
    placeForkMergeCards(
      places.flatMap((place) => {
        const shell = get(environmentThreadShells.quietThreadShellAtom(place.ref));
        if (shell === null) return [];
        const live = threadRowLiveState(shell, threadRowTurnOf(resolveThreadListStatus(shell)));
        return [
          {
            ...place,
            pullRequests: shell.pullRequests,
            branch: shell.branch,
            own: resolveThreadOwnedCurrentPullRequestLink(shell),
            readyCard: shownReadyCardLink(live, readyCardsShown),
            busy: !live.idle,
            scope: `${shell.environmentId}\t${shell.projectId}`,
            latestRunId: shell.latestRun?.runId ?? null,
          },
        ];
      }),
    ),
  ).pipe(
    Atom.withEquality<ReadonlyArray<PlacedForkMergeCard>>(Equal.equals),
    Atom.withLabel("fork-merge-cards"),
  );
});

const EMPTY_ATOM = Atom.make(NO_MERGE_CARDS);

/** The merge cards of the timeline whose launched rows `placesKey` lists (forkMergeCardPlacesKey). */
export function useForkMergeCards(placesKey: string): ReadonlyArray<PlacedForkMergeCard> {
  return useAtomValue(placesKey === "" ? EMPTY_ATOM : mergeCardsAtom(placesKey));
}
