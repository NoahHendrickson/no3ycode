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
import type { MergedThread } from "./forkMergeStrips";
import {
  type ForkMergeWindow,
  type ForkThreadRow,
  forkThreadRowRef,
  launchThreadRef,
} from "./threadLaunch.logic";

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
      if (item.kind !== "launch" || item.mergeOnly === true) continue;
      const ref = launchThreadRef(item.launch, activeEnvironmentId);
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

/** What a row list draws: a merge card, the list's one merge strip, a thread's own row, or only
    the next steps a merged thread offers. */
type ForkThreadRowItem =
  | { readonly kind: "card"; readonly id: string; readonly card: PlacedForkMergeCard }
  | {
      readonly kind: "strip";
      readonly id: string;
      readonly threadRefs: ReadonlyArray<ScopedThreadRef>;
    }
  | { readonly kind: "row" | "offer"; readonly id: string; readonly row: ForkThreadRow };

/** Whether a merge falls in a reply's window. One with no known time counts as the latest. */
function mergedWithin(mergedAt: string | null, { after, until }: ForkMergeWindow): boolean {
  const at = mergedAt === null ? Number.NaN : Date.parse(mergedAt);
  if (Number.isNaN(at)) return until === null;
  return (after === null || at > Date.parse(after)) && (until === null || at <= Date.parse(until));
}

/** A reply's thread rows as drawn. A carded thread's rows give way to its card, at the card's
    anchor row. A merged thread draws no row anywhere: it is one line of the strip at the list's
    first merge, under the first reply about it after the merge. What it offers next goes under the
    latest reply about it. */
export function forkThreadRowItems(
  rows: ReadonlyArray<ForkThreadRow>,
  cards: ReadonlyArray<PlacedForkMergeCard>,
  mergedThreads: ReadonlyArray<MergedThread>,
  activeEnvironmentId: EnvironmentId,
): ReadonlyArray<ForkThreadRowItem> {
  const cardOf = new Map<string, PlacedForkMergeCard>();
  for (const card of cards) {
    for (const line of card.lines) cardOf.set(scopedThreadKey(line.threadRef), card);
  }
  const mergedOf = new Map(mergedThreads.map((thread) => [thread.key, thread]));
  const items: ForkThreadRowItem[] = [];
  // By thread, since a replayed launch call gives one thread two rows.
  const strip = new Map<string, ScopedThreadRef>();
  let stripAt: { readonly index: number; readonly id: string } | null = null;
  for (const row of rows) {
    const { id } = row;
    const launch = row.kind === "launch" ? row : null;
    const ref = forkThreadRowRef(row, activeEnvironmentId);
    const key = ref === null ? null : scopedThreadKey(ref);
    const card = launch === null || key === null ? undefined : cardOf.get(key);
    const merged = key === null ? undefined : mergedOf.get(key);
    if (card !== undefined) {
      if (launch?.mergeOnly !== true && card.anchorRowId === id) {
        items.push({ kind: "card", id, card });
      }
    } else if (ref !== null && key !== null && merged !== undefined) {
      const mergeWindow = launch?.mergeWindow;
      if (mergeWindow === undefined || mergedWithin(merged.mergedAt, mergeWindow)) {
        stripAt ??= { index: items.length, id };
        strip.set(key, ref);
      }
      if (merged.offers && launch?.mergeOnly !== true) {
        items.push({ kind: "offer", id: `offer:${id}`, row });
      }
    } else if (launch?.mergeOnly !== true) {
      items.push({ kind: "row", id, row });
    }
  }
  if (stripAt !== null) {
    const threadRefs = [...strip.values()];
    items.splice(stripAt.index, 0, { kind: "strip", id: stripAt.id, threadRefs });
  }
  return items;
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
