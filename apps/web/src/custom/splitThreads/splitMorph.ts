/**
 * Pairing and unpairing morph — see `.fork/customizations.yaml#fork-split-threads`.
 * Names live only for the transition: a named element gets its own surface,
 * which breaks backdrop-filter on Glass.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { flushSync } from "react-dom";

import { findSplitPair, type SplitSide } from "./splitThreadPairs";
import { useSplitThreadStore } from "./splitThreadStore";

const MORPH_ATTRIBUTE = "data-fork-split-morph";
/** On the root while a drop's panes move: the side the dragged thread took. */
const SIDE_ATTRIBUTE = "data-fork-split-morph-side";
/** On the root for a drop: where the card was let go. */
const INTO_ATTRIBUTE = "data-fork-split-morph-into";
const PANE_STAY = "fork-split-pane-stay";
const PANE_IN = "fork-split-pane-in";
const FLOAT = "fork-split-float";
const ITEM_ATTRIBUTE = "data-fork-split-item";
export const PAIR_SELECTOR = "[data-fork-split-pair], [data-fork-split-tab-group]";
// The sidebar list's rows and the tab strip's tabs, outside any pair.
const ROW_SELECTOR = "[data-fork-thread-list] li, [data-fork-thread-tabs] nav > *";

const onScreen = (element: Element) => {
  const rect = element.getBoundingClientRect();
  return rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
};

/** A named row paints over the page for the morph, so one the list clips must not show by name. */
const unclipped = (row: Element) => {
  const list = row.closest('[data-slot="scroll-area-viewport"]')?.getBoundingClientRect();
  const rect = row.getBoundingClientRect();
  return list === undefined || (rect.top >= list.top && rect.bottom <= list.bottom);
};

const nameAs = (
  element: HTMLElement,
  name: string,
  kind:
    | "fork-split-morph"
    | "fork-split-morph fork-split-pair"
    | "fork-split-row"
    | "fork-split-row fork-split-row-in"
    | "fork-split-pane"
    | "fork-split-float",
) => {
  element.style.viewTransitionName = name;
  element.style.setProperty("view-transition-class", kind);
};

const unname = (element: HTMLElement) => {
  element.style.viewTransitionName = "";
  element.style.removeProperty("view-transition-class");
};

/** Names the rows on screen that the update keeps: React reuses their nodes, so they
    slide. The involved items and pair rows are named by key instead. */
function nameRows(keys: readonly string[]): HTMLElement[] {
  const rows = [...document.querySelectorAll<HTMLElement>(ROW_SELECTOR)].filter(
    (row) =>
      !keys.includes(row.getAttribute(ITEM_ATTRIBUTE) ?? "") &&
      !row.matches(PAIR_SELECTOR) &&
      !row.parentElement?.closest(PAIR_SELECTOR) &&
      onScreen(row),
  );
  // Read before any name is written. A row coming in from under the list's edge fades in, clear
  // of the one sliding out of its place.
  const kinds = rows.map((row) =>
    unclipped(row) ? "fork-split-row" : "fork-split-row fork-split-row-in",
  );
  rows.forEach((row, index) => nameAs(row, `fork-split-row-${index}`, kinds[index]!));
  return rows;
}

type TransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void>) => SplitMorph;
};

interface SplitMorph {
  readonly finished: Promise<void>;
  readonly skipTransition: () => void;
}

let running: SplitMorph | null = null;

/** Jumps a morph still playing to its end, so a new drag starts from the settled page. */
export const finishSplitMorph = () => running?.skipTransition();

/** What a drag let go of (splitThreadDrag), still drawn where it was dropped. */
interface Drop {
  readonly into: "card" | "chat";
  /** The carried card, which opens into the new pane when dropped on the chat. */
  readonly card: HTMLElement;
  /** The thread the dragged one joins: its row becomes the pair's. */
  readonly joins: string;
  /** Null when no open pane stays open. */
  readonly panes: { readonly staying: HTMLElement; readonly side: SplitSide } | null;
}

/** The workspace on one side of the column; a chat on its own is on both. */
export const paneRootAt = (side: SplitSide) =>
  document.querySelector<HTMLElement>(
    `[data-fork-split-threads] > [data-fork-split-side="${side}"] [data-fork-workspace-root], [data-fork-thread-panes]:not([data-fork-split-threads]) > :not([data-fork-split-pane="floating"]) [data-fork-workspace-root]`,
  );

// The longest the morph holds the page for a route change: no frame paints until it ends.
const ROUTE_WAIT_MS = 200;

/** While true, other list motion stands down so the morph captures the settled layout. */
export const isSplitMorphing = () => document.documentElement.hasAttribute(MORPH_ATTRIBUTE);

/** Names each involved, visible item and the pair rows holding them; returns the named.
    A key in `joined` shows only as part of its pair row. */
function nameInvolved(keys: readonly string[], joined: readonly string[] = []): HTMLElement[] {
  const named: HTMLElement[] = [];
  const seen = new Set<string>();
  for (const element of document.querySelectorAll<HTMLElement>(`[${ITEM_ATTRIBUTE}]`)) {
    const index = keys.indexOf(element.getAttribute(ITEM_ATTRIBUTE) ?? "");
    // One name per key: the sidebar and the tab strip both carry it, but only one shows.
    if (index < 0 || seen.has(keys[index]!) || !onScreen(element)) continue;
    seen.add(keys[index]!);
    if (!joined.includes(keys[index]!)) {
      nameAs(element, `fork-split-item-${index}`, "fork-split-morph");
      named.push(element);
    }
    const pairRow = element.closest<HTMLElement>(PAIR_SELECTOR);
    if (pairRow && !named.includes(pairRow)) {
      // A pair row is named for its members, so the old and new pairs differ.
      const members = [...pairRow.querySelectorAll(`[${ITEM_ATTRIBUTE}]`)]
        .map((member) => keys.indexOf(member.getAttribute(ITEM_ATTRIBUTE) ?? ""))
        .join("-");
      nameAs(pairRow, `fork-split-pair-${members}`, "fork-split-morph fork-split-pair");
      named.push(pairRow);
    }
  }
  return named;
}

/** The moving panes paint over the page, so the floating thread must be lifted over them. */
function nameFloat(): HTMLElement[] {
  const float = document.querySelector<HTMLElement>('[data-fork-split-pane="floating"]');
  if (!float) return [];
  nameAs(float, FLOAT, "fork-split-float");
  return [float];
}

/** Before a drop's update. The dragged thread's own row only closes up: the drop starts from the
    carried card and from the row it joins, which is the pair's row from here on. */
function nameDropped(keys: readonly string[], pair: readonly string[], drop: Drop): HTMLElement[] {
  const joined = [...document.querySelectorAll<HTMLElement>(`[${ITEM_ATTRIBUTE}]`)].find(
    (item) => item.getAttribute(ITEM_ATTRIBUTE) === drop.joins && onScreen(item),
  );
  const named = nameInvolved(keys, pair);
  if (joined) {
    const row = joined.closest<HTMLElement>(PAIR_SELECTOR) ?? joined;
    const members = pair.map((key) => keys.indexOf(key)).join("-");
    nameAs(row, `fork-split-pair-${members}`, "fork-split-morph fork-split-pair");
    named.push(row);
  }
  if (drop.into === "chat") {
    nameAs(drop.card, PANE_IN, "fork-split-pane");
    named.push(drop.card);
  }
  if (drop.panes) {
    nameAs(drop.panes.staying, PANE_STAY, "fork-split-pane");
    named.push(drop.panes.staying, ...nameFloat());
  }
  return named;
}

/** After it: the pane that stayed, and the one that came in. */
function nameDroppedPanes(side: SplitSide): HTMLElement[] {
  const staying = paneRootAt(side === "left" ? "right" : "left");
  const incoming = paneRootAt(side);
  // A route change too slow for the morph leaves one pane on both sides.
  if (!staying || !incoming || staying === incoming) return [];
  nameAs(staying, PANE_STAY, "fork-split-pane");
  nameAs(incoming, PANE_IN, "fork-split-pane");
  return [staying, incoming];
}

function markDrop(root: HTMLElement, drop: Drop | undefined) {
  for (const attribute of [SIDE_ATTRIBUTE, INTO_ATTRIBUTE]) root.removeAttribute(attribute);
  if (!drop) return;
  root.setAttribute(INTO_ATTRIBUTE, drop.into);
  if (drop.panes) root.setAttribute(SIDE_ATTRIBUTE, drop.panes.side);
}

/** Runs `update` (a pair or unpair of `refs`) inside the morph, or directly where
    view transitions are unavailable. A promise it returns (a route change) joins the end
    state if it settles quickly. After a drop the panes move too. */
export function morphSplitPairs(
  refs: readonly ScopedThreadRef[],
  update: () => Promise<unknown> | void,
  drop?: Drop,
): void {
  const transitionDocument = document as TransitionDocument;
  if (!transitionDocument.startViewTransition) {
    void update();
    return;
  }
  // The refs and their partners now: a thread paired elsewhere leaves that pair.
  const { pairs } = useSplitThreadStore.getState();
  const keys = [
    ...new Set(
      refs
        .flatMap((ref) => {
          const pair = findSplitPair(pairs, ref);
          return pair ? [ref, pair.a, pair.b] : [ref];
        })
        .map((ref) => scopedThreadKey(ref)),
    ),
  ];
  const root = document.documentElement;
  const pair = refs.map((ref) => scopedThreadKey(ref));
  let named = drop ? nameDropped(keys, pair, drop) : nameInvolved(keys);
  markDrop(root, drop);
  const rows = nameRows(keys);
  root.setAttribute(MORPH_ATTRIBUTE, "");
  const transition = transitionDocument.startViewTransition(async () => {
    named.forEach(unname);
    let pending: unknown;
    flushSync(() => {
      pending = update();
    });
    if (pending instanceof Promise) {
      await Promise.race([pending, new Promise((resolve) => setTimeout(resolve, ROUTE_WAIT_MS))]);
    }
    named = nameInvolved(keys, drop ? pair : []);
    rows.filter((row) => !unclipped(row)).forEach(unname);
    if (drop?.panes) named.push(...nameDroppedPanes(drop.panes.side), ...nameFloat());
  });
  running = transition;
  void transition.finished.finally(() => {
    named.forEach(unname);
    rows.forEach(unname);
    // A later morph skips this one and owns the root's marks now.
    if (running !== transition) return;
    running = null;
    root.removeAttribute(MORPH_ATTRIBUTE);
    markDrop(root, undefined);
  });
}
