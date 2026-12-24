/**
 * Split threads — two threads sharing the chat column. See
 * `.fork/customizations.yaml#fork-split-threads`.
 *
 * A pair is two thread refs in pane order (`a` left, `b` right). A thread
 * belongs to at most one pair, so pairing a thread that is already paired
 * moves it, and its old partner goes back to being a thread of its own.
 * Drafts pair by the thread id they reserve, which the promoted thread
 * keeps, so a pair survives the first send without being rewritten.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

export interface SplitThreadPair {
  readonly a: ScopedThreadRef;
  readonly b: ScopedThreadRef;
  /** The left pane's share of the column, dragged on the divider; even when unset. */
  readonly ratio?: number;
}

export const DEFAULT_SPLIT_RATIO = 0.5;

export const isSplitRatio = (value: unknown): value is number =>
  typeof value === "number" && value > 0 && value < 1;

export const sameThread = (a: ScopedThreadRef | null, b: ScopedThreadRef | null) =>
  a !== null && b !== null && scopedThreadKey(a) === scopedThreadKey(b);

const pairHas = (pair: SplitThreadPair, key: string) =>
  scopedThreadKey(pair.a) === key || scopedThreadKey(pair.b) === key;

export function findSplitPair(
  pairs: readonly SplitThreadPair[],
  ref: ScopedThreadRef,
): SplitThreadPair | null {
  const key = scopedThreadKey(ref);
  return pairs.find((pair) => pairHas(pair, key)) ?? null;
}

/** Pairs are only dropped when one is popped out or its partner turns up
    missing on screen, so a pair whose threads are deleted elsewhere would
    otherwise stay stored forever. The oldest go first. */
const MAX_SPLIT_PAIRS = 50;

/** `a` takes the left pane, `b` the right. Pairing a thread with itself is a no-op. A new pair
    starts even; one that edits an open split passes its `ratio` on. */
export function pairSplitThreads(
  pairs: readonly SplitThreadPair[],
  a: ScopedThreadRef,
  b: ScopedThreadRef,
  ratio?: number,
): readonly SplitThreadPair[] {
  const aKey = scopedThreadKey(a);
  const bKey = scopedThreadKey(b);
  if (aKey === bKey) return pairs;
  const added: SplitThreadPair = ratio === undefined ? { a, b } : { a, b, ratio };
  return [...pairs.filter((pair) => !pairHas(pair, aKey) && !pairHas(pair, bKey)), added].slice(
    -MAX_SPLIT_PAIRS,
  );
}

export function unpairSplitThread(
  pairs: readonly SplitThreadPair[],
  ref: ScopedThreadRef,
): readonly SplitThreadPair[] {
  const key = scopedThreadKey(ref);
  const next = pairs.filter((pair) => !pairHas(pair, key));
  return next.length === pairs.length ? pairs : next;
}

/** Sets the left pane's share on the pair holding `ref`; no pair, no change. */
export function resizeSplitPair(
  pairs: readonly SplitThreadPair[],
  ref: ScopedThreadRef,
  ratio: number,
): readonly SplitThreadPair[] {
  const key = scopedThreadKey(ref);
  const index = pairs.findIndex((pair) => pairHas(pair, key));
  const pair = pairs[index];
  if (pair === undefined || !isSplitRatio(ratio) || pair.ratio === ratio) return pairs;
  return pairs.with(index, { ...pair, ratio });
}

export type SplitSide = "left" | "right";

/** What dropping a dragged thread does. Threads are scoped keys. */
export interface SplitDropPlan {
  readonly left: string;
  readonly right: string;
  /** The one the dragged thread joins. */
  readonly joins: string;
  /** Takes a pane of the open split, at its width, rather than making a new pair. */
  readonly replaces: boolean;
  /** The open thread that stays open and the side it is on now, if one does. */
  readonly staying: string | null;
  readonly stayingSide: SplitSide | null;
  /** The side the other pane comes in on. */
  readonly incoming: SplitSide;
  /** The thread that loses its pane in the open split to this drop. */
  readonly displaced: string | null;
}

/** A card dropped on keeps the left pane. On the chat the dragged thread takes the side it is held
    over, and one pane's own thread held over the other swaps the two. `open` is what each side
    shows now; a chat on its own is on both. Null when the drop would change nothing. */
export function planSplitDrop(
  open: { readonly left: string; readonly right: string } | null,
  dragged: string,
  onto: { readonly card: string } | { readonly side: SplitSide },
): SplitDropPlan | null {
  const split = open !== null && open.left !== open.right;
  let joins: string;
  let side: SplitSide = "right";
  if ("card" in onto) {
    joins = onto.card;
  } else {
    if (open === null || open[onto.side] === dragged) return null;
    side = onto.side;
    const other = open[side === "left" ? "right" : "left"];
    joins = other === dragged ? open[side] : other;
  }
  if (joins === dragged) return null;
  const shown = open === null ? [] : [open.left, open.right];
  const staying = [joins, dragged].find((key) => shown.includes(key)) ?? null;
  return {
    left: side === "left" ? dragged : joins,
    right: side === "left" ? joins : dragged,
    joins,
    replaces: split && "side" in onto,
    staying,
    stayingSide: staying === null ? null : staying === open?.left ? "left" : "right",
    // The open thread dragged onto a card moves over for it.
    incoming: staying === dragged ? "left" : side,
    displaced:
      split && staying !== null
        ? (shown.find((key) => key !== joins && key !== dragged) ?? null)
        : null,
  };
}

export const sameSplitDropPlan = (a: SplitDropPlan, b: SplitDropPlan) =>
  (Object.keys(a) as (keyof SplitDropPlan)[]).every((field) => a[field] === b[field]);
