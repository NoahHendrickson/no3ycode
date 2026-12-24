/**
 * A conversation's merge cards — see `.fork/customizations.yaml#fork-thread-launch-cards`. Threads
 * whose PRs merge one after another read as one checklist, and several PRs ready at once as one
 * card that merges them in order, instead of a row and a card per thread. Shared by web and iOS.
 */
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";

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
  /** Where a merge request to it is sent from (its environment and project): ready PRs share a
      card, and its one Merge all, only within one. */
  readonly scope: string;
}

/** Where a line's PR stands, as the card says it. */
export type ForkMergeStage =
  | { readonly kind: "merged" | "closed" | "checks-failing" | "conflicts" }
  | { readonly kind: "working" | "checks-running" | "ready" | "open" }
  /** Its thread waits for this PR, another line's, to merge first. */
  | { readonly kind: "after"; readonly number: number };

export interface ForkMergeCardLine<T> {
  readonly thread: T;
  /** The PR the line is about: the thread's own in a queue, its ready card's in a ready card. */
  readonly link: ThreadPullRequestLink;
  readonly stage: ForkMergeStage;
}

export interface ForkMergeCard<T> {
  /** `queue`: threads merging one after another; `ready`: PRs ready, not yet sent to merge. */
  readonly kind: "queue" | "ready";
  /** In merge order. */
  readonly lines: ReadonlyArray<ForkMergeCardLine<T>>;
  /** The branch the PRs merge into, when they all name the same one. */
  readonly base: string | null;
}

/** A PR that will not merge any further: merged, or closed. */
function forkMergeSettled(link: ThreadPullRequestLink): boolean {
  return link.snapshot?.state === "merged" || link.snapshot?.state === "closed";
}

const stageSettled = ({ kind }: ForkMergeStage) => kind === "merged" || kind === "closed";

/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
export function forkMergeStageLabel(stage: ForkMergeStage): string {
  switch (stage.kind) {
    case "merged":
      return "Merged";
    case "closed":
      return "Closed";
    case "after":
      return `After #${stage.number}`;
    case "checks-failing":
      return "Checks failing";
    case "conflicts":
      return "Conflicts";
    case "working":
      return "Working";
    case "checks-running":
      return "Checks running";
    case "ready":
      return "Ready";
    case "open":
      return "Open";
  }
}

/** A merge card's header and how far it is: `aside`, a queue's count while it runs; `finished`, a
    queue with nothing left to merge, which folds: "merged" when all its PRs merged, "done" when one
    closed instead; `now`, the queue's line under way. */
export function forkMergeCardProgress<Line extends { readonly stage: ForkMergeStage }>(card: {
  readonly kind: "queue" | "ready";
  readonly base: string | null;
  readonly lines: ReadonlyArray<Line>;
}): {
  readonly title: string;
  readonly aside: string | null;
  readonly finished: "merged" | "done" | null;
  readonly now: Line | null;
} {
  const into = card.base === null ? "" : ` into ${card.base}`;
  const count = card.lines.length;
  if (card.kind === "ready") {
    return { title: `${count} ready to merge${into}`, aside: null, finished: null, now: null };
  }
  const merged = card.lines.filter((line) => line.stage.kind === "merged").length;
  const now = card.lines.find((line) => !stageSettled(line.stage)) ?? null;
  if (now !== null) {
    return { title: `Merging${into}`, aside: `${merged} of ${count} merged`, finished: null, now };
  }
  return merged === count
    ? { title: `Merged ${count} PRs${into}`, aside: null, finished: "merged", now }
    : { title: `Merged ${merged} of ${count} PRs${into}`, aside: null, finished: "done", now };
}
/* oxlint-enable t3code/no-untranslated-copy */

/** A merge card's line tone: merged, the one merging now, one still to come, or one that failed. */
export type ForkMergeLineTone = "done" | "now" | "later" | "failed";

export function forkMergeLineTone(stage: ForkMergeStage, now: boolean): ForkMergeLineTone {
  if (stage.kind === "merged") return "done";
  if (stage.kind === "closed" || stage.kind === "checks-failing" || stage.kind === "conflicts") {
    return "failed";
  }
  return now ? "now" : "later";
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

/** The threads that wait on another's PR (they watch, or watched, it without owning it) as merge
    queues, in merge order; then, for each scope, repository and base where two or more others
    show a ready-to-merge card, one card for those, in the order given. A thread sits in one card
    at most; a lone ready PR keeps its own card. */
export function forkMergeCards<T extends ForkMergeCardThread>(
  threads: ReadonlyArray<T>,
): ReadonlyArray<ForkMergeCard<T>> {
  const ownerOf = new Map<string, number>();
  threads.forEach((thread, index) => {
    if (thread.own !== null) ownerOf.set(threadPullRequestKeyOf(thread.own), index);
  });
  const waitsOn = threads.map((thread, index) => {
    if (thread.own === null) return [];
    const owned = new Set(threadOwnedPullRequests(thread).map(threadPullRequestKeyOf));
    const targets = new Set<number>();
    for (const link of thread.pullRequests) {
      // A link kept only for context is no wait; a watch, live or ended, is.
      if (link.watch === undefined && link.endedWatch === undefined) continue;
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
  const groups = new Map<number, number[]>();
  threads.forEach((_, index) => {
    const members = groups.get(find(index)) ?? [];
    members.push(index);
    groups.set(find(index), members);
  });

  const cards: ForkMergeCard<T>[] = [];
  const queued = new Set<number>();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const order = mergeOrder(members, waitsOn, threads);
    for (const index of order) queued.add(index);
    cards.push({
      kind: "queue",
      base: sharedBase(order.map((index) => threads[index]!.own!)),
      lines: order.map((index) => {
        const thread = threads[index]!;
        const after =
          waitsOn[index]!.map((target) => threads[target]!.own!).find(
            (link) => !forkMergeSettled(link),
          ) ?? null;
        return {
          thread,
          link: thread.own!,
          stage: forkMergeStage(thread.own!, after, thread.busy),
        };
      }),
    });
  }

  const ready = new Map<string, Array<ForkMergeCardLine<T>>>();
  threads.forEach((thread, index) => {
    const link = thread.readyCard;
    if (queued.has(index) || link === null || link.stack !== null) return;
    const key = [thread.scope, link.host, link.repository, link.snapshot?.baseBranch].join("\0");
    const lines = ready.get(key) ?? [];
    lines.push({ thread, link, stage: forkMergeStage(link, null, thread.busy) });
    ready.set(key, lines);
  });
  for (const lines of ready.values()) {
    if (lines.length < 2) continue;
    cards.push({ kind: "ready", base: sharedBase(lines.map((line) => line.link)), lines });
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
        waitsOn[index]!.every((target) => placed.has(target)),
    );
    // A cycle never comes from a real queue; it keeps the rest as given.
    const [index] = pending.splice(next === -1 ? 0 : next, 1);
    placed.add(index!);
    order.push(index!);
  }
  return order;
}

function sharedBase(links: ReadonlyArray<ThreadPullRequestLink>): string | null {
  const bases = new Set(links.map((link) => link.snapshot?.baseBranch));
  const [base] = bases;
  return bases.size === 1 && base != null ? base : null;
}

/** A thread's open question or approval, by its request id; `since`, when it was asked. */
export interface ForkNeedsYouAsk {
  readonly id: string;
  readonly kind: "question" | "approval";
  readonly since: string;
}

export interface ForkNeedsYouThread extends ForkMergeCardThread {
  /** What it waits on the owner for, where the conversation answers inline; else null. */
  readonly ask: ForkNeedsYouAsk | null;
}

export type ForkNeedsYouLine<T> =
  | { readonly kind: "ask"; readonly thread: T; readonly ask: ForkNeedsYouAsk }
  | {
      readonly kind: "ready";
      readonly thread: T;
      readonly link: ThreadPullRequestLink;
      /** A ready card keeps its PR after checks fail or the thread resumes; this says so. */
      readonly stage: ForkMergeStage;
    };

/** Everything waiting on the owner at once: asks oldest first, then ready PRs as given. A thread
    that asks while its PR is ready has a line for each. */
export interface ForkNeedsYouCard<T> {
  readonly lines: ReadonlyArray<ForkNeedsYouLine<T>>;
  /** The ready lines' own merge card, when one Merge all can merge every one of them in order. */
  readonly mergeAll: ForkMergeCard<T> | null;
}

/**
 * A conversation's cards: forkMergeCards, unless two or more things wait on the owner and one of
 * them is a question or approval. Then they stack in one "needs you" card, which takes in the
 * ready PRs' cards; a queue stays its own card, its threads out of the stack. One ask alone keeps
 * its own card, and ready PRs alone keep forkMergeCards' cards.
 */
export function forkNeedsYouCards<T extends ForkNeedsYouThread>(
  threads: ReadonlyArray<T>,
): {
  readonly mergeCards: ReadonlyArray<ForkMergeCard<T>>;
  readonly needsYou: ForkNeedsYouCard<T> | null;
} {
  const mergeCards = forkMergeCards(threads);
  const queued = new Set(
    mergeCards.flatMap((card) =>
      card.kind === "queue" ? card.lines.map((line) => line.thread) : [],
    ),
  );
  const free = threads.filter((thread) => !queued.has(thread));
  // Hermes has no toSorted; flatMap returns this call's own array.
  const asks = free
    .flatMap((thread) => (thread.ask === null ? [] : [{ thread, ask: thread.ask }]))
    .sort((left, right) => Date.parse(left.ask.since) - Date.parse(right.ask.since));
  const ready = free.flatMap((thread) =>
    thread.readyCard === null ? [] : [{ thread, link: thread.readyCard }],
  );
  if (asks.length === 0 || asks.length + ready.length < 2) return { mergeCards, needsYou: null };
  const readyCards = mergeCards.filter((card) => card.kind === "ready");
  const [only] = readyCards;
  return {
    mergeCards: mergeCards.filter((card) => card.kind === "queue"),
    needsYou: {
      lines: [
        ...asks.map(({ thread, ask }) => ({ kind: "ask" as const, thread, ask })),
        ...ready.map(({ thread, link }) => ({
          kind: "ready" as const,
          thread,
          link,
          stage: forkMergeStage(link, null, thread.busy),
        })),
      ],
      mergeAll:
        readyCards.length === 1 && only !== undefined && only.lines.length === ready.length
          ? only
          : null,
    },
  };
}
