/**
 * Keeps an open question or approval card still while the owner points at it or types in it — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The card sits after its wake's reply, so a
 * reply landing above it, or another thread's question stacking the two in a "needs you" card,
 * would otherwise move it out from under a click.
 */
import type { LegendListRef } from "@legendapp/list/react";
import { type RefObject, useState, useSyncExternalStore } from "react";

import type { TimelineNavigation } from "~/components/chat/timelineViewport";
import { useStableCallback } from "~/hooks/useStableCallback";

import type { ForkTimelineCards } from "./forkMergeCards";

/** How long a hold outlasts the pointer or focus leaving, so a slip off the card keeps it still. */
const LEAVE_GRACE_MS = 600;

/** On the timeline's scroll node while a card is held; "moved" once its rows changed meanwhile,
    which opens ForkAnsweringRoom (ForkAnswering.tsx). */
const HELD = "forkAnswering";
const HELD_ROW = "data-fork-answering-row";

/** The timeline's own scrolls to the end wait for a held card. */
export function isForkAnswering(scrollNode: HTMLElement | null | undefined): boolean {
  return scrollNode?.dataset[HELD] !== undefined;
}

/** A click, or Space on one of the held card's buttons: answering, not scrolling. */
export function isForkAnsweringInput(
  navigation: TimelineNavigation,
  scrollNode: HTMLElement | null | undefined,
): boolean {
  if (!isForkAnswering(scrollNode)) return false;
  if (navigation.source === "pointer") return !navigation.onScrollbar;
  return (
    navigation.source === "key" &&
    navigation.key === " " &&
    document.activeElement?.closest(`[${HELD_ROW}]`) != null
  );
}

export function markForkAnsweringMoved(inside: HTMLElement) {
  const scrollNode = inside.closest<HTMLElement>("[data-fork-answering]");
  if (scrollNode !== null) scrollNode.dataset[HELD] = "moved";
}

export interface ForkAnsweringHold {
  readonly subscribe: (listener: () => void) => () => void;
  /** The merge and "needs you" cards as they were when the hold began, or null. */
  readonly heldCards: () => ForkTimelineCards | null;
  readonly attach: (card: HTMLElement, cards: () => ForkTimelineCards) => () => void;
  /** The reader scrolls the timeline themselves, which ends the hold. */
  readonly navigated: (navigation: TimelineNavigation) => void;
}

/** `resumeEnd`: after a hold, return to the end the timeline follows. */
function createForkAnsweringHold(
  list: () => LegendListRef | null,
  resumeEnd: () => void,
): ForkAnsweringHold {
  let held: {
    readonly card: HTMLElement;
    readonly row: HTMLElement;
    readonly cards: ForkTimelineCards;
  } | null = null;
  let leaving: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const set = (next: typeof held) => {
    held = next;
    for (const listener of listeners) listener();
  };
  const begin = (card: HTMLElement, cards: ForkTimelineCards) => {
    clearTimeout(leaving);
    if (held?.card === card) return;
    if (held !== null) end(held.card, false);
    const scrollNode: HTMLElement | null = list()?.getScrollableNode() ?? null;
    const row = card.closest<HTMLElement>("[data-timeline-row-id]");
    const key = row?.dataset.timelineRowId;
    if (scrollNode === null || row === null || key === undefined) return;
    // Anchoring alone does not stop the list following its end.
    list()?.cancelScroll();
    list()?.anchorVisibleContent({ key });
    scrollNode.dataset[HELD] = "still";
    // The list holds the row's top; its space above the card must not change with its neighbour
    // either (ForkAnswering.css).
    const style = getComputedStyle(row);
    row.style.setProperty("--fork-held-top", style.paddingTop);
    row.style.setProperty(
      "--fork-held-above",
      style.getPropertyValue("--fork-request-card-above") || "0px",
    );
    row.setAttribute(HELD_ROW, "");
    set({ card, row, cards });
  };
  const end = (card: HTMLElement, resume: boolean) => {
    if (held?.card !== card) return;
    clearTimeout(leaving);
    held.row.removeAttribute(HELD_ROW);
    const scrollNode: HTMLElement | null = list()?.getScrollableNode() ?? null;
    if (scrollNode !== null) delete scrollNode.dataset[HELD];
    list()?.cancelScroll();
    set(null);
    if (resume) resumeEnd();
  };
  const answering = (card: HTMLElement) =>
    card.matches(":hover") || card.querySelector(":focus-visible") !== null;
  const leave = (card: HTMLElement) => {
    clearTimeout(leaving);
    leaving = setTimeout(() => {
      if (!answering(card)) end(card, true);
    }, LEAVE_GRACE_MS);
  };
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    heldCards: () => held?.cards ?? null,
    attach: (card, cards) => {
      const listening = new AbortController();
      const on = (types: ReadonlyArray<keyof HTMLElementEventMap>, handle: () => void) => {
        for (const type of types) {
          card.addEventListener(type, handle, { passive: true, signal: listening.signal });
        }
      };
      // Not pointerenter: a card scrolled under a resting pointer is not being answered.
      on(["pointermove", "pointerdown"], () => begin(card, cards()));
      // A clicked option keeps focus; only typing and keyboard use count.
      on(["focusin", "keydown"], () => {
        if (card.querySelector(":focus-visible") !== null) begin(card, cards());
      });
      on(["pointerleave", "focusout"], () => leave(card));
      return () => {
        listening.abort();
        // Not inside React's commit, which the list's scrolling could re-enter.
        queueMicrotask(() => end(card, true));
      };
    },
    navigated: (navigation) => {
      if (held === null || isForkAnsweringInput(navigation, list()?.getScrollableNode())) return;
      end(held.card, false);
    },
  };
}

/** A timeline's hold. `followsEnd`: it keeps its live end in view. */
export function useForkAnsweringHoldFor(
  listRef: RefObject<LegendListRef | null>,
  followsEnd: boolean,
): ForkAnsweringHold {
  const list = useStableCallback(() => listRef.current);
  const resumeEnd = useStableCallback(() => {
    if (!followsEnd) return;
    const animated = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    void listRef.current?.scrollToEnd({ animated });
  });
  const [hold] = useState(() => createForkAnsweringHold(list, resumeEnd));
  return hold;
}

/** The cards a held timeline keeps showing, or null while nothing is held. */
export function useForkHeldCards(hold: ForkAnsweringHold): ForkTimelineCards | null {
  return useSyncExternalStore(hold.subscribe, hold.heldCards);
}
