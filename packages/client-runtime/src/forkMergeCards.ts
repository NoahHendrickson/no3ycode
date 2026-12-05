/**
 * A conversation's merge cards — see `.fork/customizations.yaml#fork-thread-launch-cards`. Threads
 * whose PRs merge one after another read as one checklist, and several PRs ready at once as one
 * card that merges them in order, instead of a row and a card per thread. Shared by web and iOS.
 */
import type { ThreadPullRequestLink } from "@t3tools/contracts";

import { threadOwnedPullRequests } from "./forkOwnedPullRequests.ts";
import { threadPullRequestStage } from "./forkThreadRowLiveState.ts";
import { threadPullRequestKeyOf } from "./threadPullRequests.ts";

export interface ForkMergeCardThread {
  readonly pullRequests: ReadonlyArray<ThreadPullRequestLink>;
  readonly branch: string | null;
  /** Its current owned PR (resolveThreadOwnedCurrentPullRequestLink). */
  readonly own: ThreadPullRequestLink | null;
  /** The PR its ready-to-merge card holds (readyCardLink), else null. */
  readonly readyCard: ThreadPullRequestLink | null;
  /** Its turn is running, or work other than a PR watch is. */
  readonly busy: boolean;
}

/** Where a line's PR stands, as the card says it. */
export type ForkMergeStage =
  | { readonly kind: "merged" | "closed" | "checks-failing" | "conflicts" }
  | { readonly kind: "working" | "checks-running" | "ready" | "open" }
  /** Its thread waits for this PR, another line's, to merge first. */
  | { readonly kind: "after"; readonly number: number };

export interface ForkMergeCard {
  /** `queue`: threads merging one after another; `ready`: PRs ready, not yet sent to merge. */
  readonly kind: "queue" | "ready";
  /** Indexes into the threads given, in merge order. */
  readonly lines: ReadonlyArray<{ readonly thread: number; readonly stage: ForkMergeStage }>;
  /** The branch the PRs merge into, when they all name the same one. */
  readonly base: string | null;
}

/** One line's stage: the PR it waits on first, then what holds the PR itself, then the thread. */
export function forkMergeStage(
  own: ThreadPullRequestLink,
  after: ThreadPullRequestLink | null,
  busy: boolean,
): ForkMergeStage {
  const snapshot = own.snapshot;
  if (snapshot?.state === "merged") return { kind: "merged" };
  if (snapshot?.state === "closed") return { kind: "closed" };
  if (after !== null) return { kind: "after", number: after.number };
  const stage = threadPullRequestStage(snapshot);
  if (stage === "checks-failing") return { kind: "checks-failing" };
  if (snapshot?.mergeability === "conflicting") return { kind: "conflicts" };
  if (busy) return { kind: "working" };
  if (stage === "checks-running") return { kind: "checks-running" };
  return stage === "ready" ? { kind: "ready" } : { kind: "open" };
}

/** The threads that wait on another's PR (they link it without owning it) as merge queues, in
    merge order; then, when two or more others show a ready-to-merge card, one card for those, in
    the order given. A thread sits in one card at most; a lone ready PR keeps its own card. */
export function forkMergeCards(
  threads: ReadonlyArray<ForkMergeCardThread>,
): ReadonlyArray<ForkMergeCard> {
  const ownerOf = new Map<string, number>();
  threads.forEach((thread, index) => {
    if (thread.own !== null) ownerOf.set(threadPullRequestKeyOf(thread.own), index);
  });
  const waitsOn = threads.map((thread, index) => {
    if (thread.own === null) return [];
    const owned = new Set(threadOwnedPullRequests(thread).map(threadPullRequestKeyOf));
    const targets = new Set<number>();
    for (const link of thread.pullRequests) {
      const key = threadPullRequestKeyOf(link);
      const owner = ownerOf.get(key);
      if (!owned.has(key) && owner !== undefined && owner !== index) targets.add(owner);
    }
    return [...targets];
  });

  const root = threads.map((_, index) => index);
  const find = (index: number): number => {
    while (root[index] !== index) index = root[index] = root[root[index]!]!;
    return index;
  };
  waitsOn.forEach((targets, index) => {
    for (const target of targets) root[find(index)] = find(target);
  });
  const components = new Map<number, number[]>();
  waitsOn.forEach((targets, index) => {
    const linked = targets.length > 0 || waitsOn.some((other) => other.includes(index));
    if (!linked) return;
    const members = components.get(find(index)) ?? [];
    members.push(index);
    components.set(find(index), members);
  });

  const cards: ForkMergeCard[] = [];
  const queued = new Set<number>();
  for (const members of components.values()) {
    const order = mergeOrder(members, waitsOn, threads);
    for (const index of order) queued.add(index);
    cards.push({
      kind: "queue",
      base: sharedBase(order, threads),
      lines: order.map((index) => {
        const after =
          waitsOn[index]!.map((target) => threads[target]!.own!).find(
            (link) => link.snapshot?.state !== "merged",
          ) ?? null;
        return {
          thread: index,
          stage: forkMergeStage(threads[index]!.own!, after, threads[index]!.busy),
        };
      }),
    });
  }

  const ready = threads.flatMap((thread, index) =>
    !queued.has(index) && thread.readyCard !== null && thread.readyCard.stack === null
      ? [index]
      : [],
  );
  if (ready.length > 1) {
    cards.push({
      kind: "ready",
      base: sharedBase(ready, threads),
      lines: ready.map((index) => ({
        thread: index,
        stage: forkMergeStage(threads[index]!.readyCard!, null, threads[index]!.busy),
      })),
    });
  }
  return cards;
}

/** Each PR after the ones it waits on; merged ones first, oldest merge first, then as given. */
function mergeOrder(
  members: ReadonlyArray<number>,
  waitsOn: ReadonlyArray<ReadonlyArray<number>>,
  threads: ReadonlyArray<ForkMergeCardThread>,
): number[] {
  const mergedAt = (index: number) => {
    const at = threads[index]!.own?.snapshot?.mergedAt;
    return at == null ? Number.POSITIVE_INFINITY : Date.parse(at);
  };
  const pending = [...members].sort(
    (left, right) => mergedAt(left) - mergedAt(right) || left - right,
  );
  const placed = new Set<number>();
  const order: number[] = [];
  while (pending.length > 0) {
    const next = pending.findIndex(
      (index) =>
        threads[index]!.own?.snapshot?.state === "merged" ||
        waitsOn[index]!.every((target) => placed.has(target) || !members.includes(target)),
    );
    // A cycle never comes from a real queue; it keeps the rest as given.
    const [index] = pending.splice(next === -1 ? 0 : next, 1);
    placed.add(index!);
    order.push(index!);
  }
  return order;
}

function sharedBase(
  indexes: ReadonlyArray<number>,
  threads: ReadonlyArray<ForkMergeCardThread>,
): string | null {
  const bases = new Set(
    indexes.map(
      (index) => (threads[index]!.own ?? threads[index]!.readyCard)?.snapshot?.baseBranch,
    ),
  );
  const [base] = bases;
  return bases.size === 1 && base != null ? base : null;
}
