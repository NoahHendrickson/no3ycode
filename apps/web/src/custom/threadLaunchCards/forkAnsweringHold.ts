/**
 * Keeps an open question or approval card still while the owner points at it or types in it — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The timeline's viewport carries the hold
 * to useTimelineFollow, which waits for it and returns to the end after.
 */
import type { LegendListRef } from "@legendapp/list/react";
import type {
  ForkHeldCards,
  ForkTimelinePlaces,
} from "@t3tools/client-runtime/fork-timeline-cards";
import { type RefObject, useState } from "react";

import type { TimelineNavigation } from "~/components/chat/timelineViewport";
import { useStableCallback } from "~/hooks/useStableCallback";

import { readForkTimelineCards } from "./forkMergeCards";

/** How long a hold outlasts the pointer or focus leaving, so a slip off the card keeps it still.
    A finger leaves after every tap, so it gets longer to make the next one. */
const LEAVE_GRACE_MS = 600;
const TOUCH_GRACE_MS = 4000;

/** What counts as the card: the thread's own request card, or the whole "needs you" card. */
const AREA = "[data-fork-thread-request-card], [data-fork-merge-card='needs-you']";

export interface ForkAnsweringHold {
  readonly subscribe: (listener: () => void) => () => void;
  /** What the cards keep while one is held; null while none is. */
  readonly held: () => ForkHeldCards | null;
  /** An open question or approval's ref: watches it until it unmounts. */
  readonly attach: (card: HTMLElement | null) => (() => void) | undefined;
  /** The timeline's rows changed, which opens ForkAnsweringRoom under a held card. */
  readonly rowsChanged: () => void;
  /** Whether a navigation only answers the held card. Scrolling ends the hold. */
  readonly answers: (navigation: TimelineNavigation) => boolean;
  /** A hold ended without the reader moving the timeline. */
  readonly onReleased: (listener: () => void) => () => void;
}

function createForkAnsweringHold(timeline: {
  readonly list: () => LegendListRef | null;
  /** The thread shown: the list is reused across threads. */
  readonly thread: () => string;
  readonly cards: () => ForkHeldCards;
}): ForkAnsweringHold {
  let held: {
    readonly card: HTMLElement;
    readonly area: HTMLElement;
    readonly row: HTMLElement;
    readonly scrollNode: HTMLElement;
    readonly thread: string;
    readonly cards: ForkHeldCards;
    readonly presses: AbortController;
  } | null = null;
  let touching = false;
  /** The last press was in the timeline but off the cards: the reader is doing something there. */
  let pressedAway = false;
  let leaving: ReturnType<typeof setTimeout> | undefined;
  const areas = new Set<Element>();
  const listeners = new Set<() => void>();
  const releasedListeners = new Set<() => void>();
  const set = (next: typeof held) => {
    held = next;
    for (const listener of listeners) listener();
  };
  const letGo = () => {
    clearTimeout(leaving);
    if (held === null) return;
    held.presses.abort();
    held.row.removeAttribute("data-fork-answering-row");
    delete held.scrollNode.dataset.forkAnswering;
  };
  const begin = (card: HTMLElement, area: HTMLElement) => {
    clearTimeout(leaving);
    pressedAway = false;
    if (held?.card === card) return;
    const list = timeline.list();
    const scrollNode: HTMLElement | null = list?.getScrollableNode() ?? null;
    const row = card.closest<HTMLElement>("[data-timeline-row-id]");
    const key = row?.dataset.timelineRowId;
    if (list === null || scrollNode === null || row === null || key === undefined) return;
    letGo();
    // Anchoring alone does not stop the list following its end.
    list.cancelScroll();
    list.anchorVisibleContent({ key });
    scrollNode.dataset.forkAnswering = "still";
    // The list holds the row's top; its space above the card must not change with its neighbour
    // either (ForkAnswering.css).
    const style = getComputedStyle(row);
    row.style.setProperty("--fork-held-top", style.paddingTop);
    row.style.setProperty(
      "--fork-held-above",
      style.getPropertyValue("--fork-request-card-above") || "0px",
    );
    row.setAttribute("data-fork-answering-row", "");
    const presses = new AbortController();
    // Ahead of the viewport's own listener, which reports the press without its target.
    document.addEventListener(
      "pointerdown",
      ({ target }) => {
        if (!(target instanceof Element)) return;
        const pressed = target.closest(AREA);
        pressedAway = scrollNode.contains(target) && (pressed === null || !areas.has(pressed));
      },
      { capture: true, passive: true, signal: presses.signal },
    );
    // Going from card to card keeps the first one's grouping, or the second could move.
    const cards = held?.cards ?? timeline.cards();
    set({ card, area, row, scrollNode, thread: timeline.thread(), cards, presses });
  };
  const end = (card: HTMLElement, resume: boolean) => {
    if (held?.card !== card) return;
    letGo();
    const sameThread = held.thread === timeline.thread();
    // Another thread's opening scroll is not this hold's to stop.
    if (sameThread) timeline.list()?.cancelScroll();
    set(null);
    if (!sameThread || !resume || pressedAway) return;
    for (const listener of releasedListeners) listener();
  };
  const focused = (area: HTMLElement) => area.querySelector(":focus-visible") !== null;
  const leave = () => {
    clearTimeout(leaving);
    leaving = setTimeout(
      () => {
        if (held === null || focused(held.area)) return;
        // A touch browser leaves :hover on what was last tapped.
        if (touching || !held.area.matches(":hover")) end(held.card, true);
      },
      touching ? TOUCH_GRACE_MS : LEAVE_GRACE_MS,
    );
  };
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    held: () => held?.cards ?? null,
    attach: (card) => {
      if (card === null) return undefined;
      const area = card.closest<HTMLElement>(AREA) ?? card;
      areas.add(area);
      const listening = new AbortController();
      const options = { passive: true, signal: listening.signal };
      // Not pointerenter: a card scrolled under a resting pointer is not being answered. Crossing
      // another card leaves alone the one being typed in.
      area.addEventListener(
        "pointermove",
        (event) => {
          touching = event.pointerType === "touch";
          if (held === null || held.area === area || !focused(held.area)) begin(card, area);
        },
        options,
      );
      area.addEventListener(
        "pointerdown",
        (event) => {
          touching = event.pointerType === "touch";
          begin(card, area);
        },
        options,
      );
      // A clicked option keeps focus; only typing and keyboard use count.
      for (const type of ["focusin", "keydown"] as const) {
        area.addEventListener(type, () => focused(area) && begin(card, area), options);
      }
      for (const type of ["pointerleave", "focusout"] as const) {
        area.addEventListener(type, () => held?.area === area && leave(), options);
      }
      return () => {
        listening.abort();
        areas.delete(area);
        // Not inside React's commit, which the list's scrolling could re-enter.
        queueMicrotask(() => end(card, true));
      };
    },
    rowsChanged: () => {
      if (held !== null) held.scrollNode.dataset.forkAnswering = "moved";
    },
    answers: (navigation) => {
      if (held === null) return false;
      if (navigation.source === "pointer" && !navigation.onScrollbar) return !pressedAway;
      // Space on one of the card's buttons.
      if (
        navigation.source === "key" &&
        navigation.key === " " &&
        held.area.contains(document.activeElement)
      ) {
        return true;
      }
      end(held.card, false);
      return false;
    },
    onReleased: (listener) => {
      releasedListeners.add(listener);
      return () => releasedListeners.delete(listener);
    },
  };
}

export function useForkAnsweringHoldFor(
  listRef: RefObject<LegendListRef | null>,
  threadKey: string,
  places: ForkTimelinePlaces,
): ForkAnsweringHold {
  const list = useStableCallback(() => listRef.current);
  const thread = useStableCallback(() => threadKey);
  const cards = useStableCallback(() => readForkTimelineCards(places));
  const [hold] = useState(() => createForkAnsweringHold({ list, thread, cards }));
  return hold;
}
