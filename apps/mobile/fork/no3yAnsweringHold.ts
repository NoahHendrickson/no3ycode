/**
 * Keeps a question or approval card still while the owner answers it in a project's chat — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. The Mac's forkAnsweringHold for touch:
 * a finger on the card or typing in it starts the hold, and it outlasts each tap long enough for
 * the next one. The feed stops following its end meanwhile, and returns there once answered.
 */
import type { LegendListRef } from "@legendapp/list/react-native";
import type { ForkHeldCards } from "@t3tools/client-runtime/fork-timeline-cards";
import { type RefObject, useSyncExternalStore } from "react";

/** How long a hold outlasts the last tap, as the Mac's does for touch. */
const TOUCH_GRACE_MS = 4000;
/** How long an answered card may take to fold: the thread's news follows the answer's reply. */
const SETTLE_MS = 3000;

type ListRef = RefObject<LegendListRef | null>;

interface Hold {
  readonly listRef: ListRef;
  /** The thread the list showed: its feed is reused across threads. */
  readonly dataKey: unknown;
  readonly rowId: string;
  /** What the cards keep: the first one touched decides, or going to a second could move it. */
  readonly cards: ForkHeldCards;
  readonly followed: boolean;
}

// One finger answers one card at a time, whichever feed it is in.
let held: Hold | null = null;
/** The last hold a pause ended, whose feed still stands where it left it. */
let paused: Hold | null = null;
let stopSettling = () => {};
let typing = false;
/** Counts touches and focuses, so a late answer knows the owner went on to something else. */
let touches = 0;
let leaving: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: Hold | null) {
  held = next;
  for (const listener of listeners) listener();
}

function begin(listRef: ListRef, rowId: string, cards: () => ForkHeldCards) {
  touches += 1;
  clearTimeout(leaving);
  const list = listRef.current;
  if (list === null) return;
  const { dataKey, isFollowingEnd } = list.getState();
  const of = (hold: Hold | null) =>
    hold?.listRef === listRef && hold.dataKey === dataKey ? hold : null;
  const same = of(held);
  if (same?.rowId === rowId) return;
  stopSettling();
  // The card left behind no longer holds, so its blur would not clear this.
  typing = false;
  // The list only anchors a row once it no longer follows its end.
  list.cancelScroll();
  list.anchorVisibleContent({ key: rowId });
  set({
    listRef,
    dataKey,
    rowId,
    cards: same?.cards ?? cards(),
    followed: same?.followed ?? (isFollowingEnd || of(paused)?.followed === true),
  });
  paused = null;
}

/** Ends the hold and gives back what it held, or what a pause let go. */
function release(): Hold | null {
  clearTimeout(leaving);
  stopSettling();
  typing = false;
  const hold = held ?? paused;
  paused = null;
  if (held !== null) set(null);
  return hold;
}

/** A pause leaves the feed where it is, or the question would slide away from its reader; only one
    at its end, or left past it by a card that folded, follows it again. */
function pause() {
  const hold = release();
  const list = hold?.listRef.current;
  if (hold === null || list == null) return;
  const { dataKey, isAtEnd } = list.getState();
  if (dataKey !== hold.dataKey) return;
  if (isAtEnd) void list.scrollToEnd({ animated: true });
  else paused = hold;
}

/** Brings the feed to its end as the answered card folds, which can be after the answer went through.
    One that did not follow its end moves only when the fold leaves it past there: iOS won't. */
function settle({ listRef, dataKey, followed }: Hold) {
  const toEnd = () => {
    const list = listRef.current;
    if (list === null) return;
    const state = list.getState();
    if (state.dataKey !== dataKey) return;
    const pastEnd = state.scroll > state.contentLength - state.scrollLength + 1;
    if (followed || pastEnd) void list.scrollToEnd({ animated: true });
  };
  let frame = requestAnimationFrame(toEnd);
  const unlisten = listRef.current?.getState().listen("totalSize", () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(toEnd);
  });
  const timeout = setTimeout(() => stopSettling(), SETTLE_MS);
  stopSettling = () => {
    stopSettling = () => {};
    clearTimeout(timeout);
    cancelAnimationFrame(frame);
    unlisten?.();
  };
}

function leave() {
  clearTimeout(leaving);
  if (!typing) leaving = setTimeout(pause, TOUCH_GRACE_MS);
}

/** One card's hold, in the feed row `rowId`. */
export interface No3yAnswering {
  readonly touch: () => void;
  readonly leave: () => void;
  readonly typing: (typing: boolean) => void;
  /** An answer is on its way; call the result once it went through, so the feed may move on. It
      stays if the owner has gone on to another question meanwhile. */
  readonly sending: () => () => void;
  /** Scrolls the held feed by `distance`, keeping the card held where that leaves it. */
  readonly reveal: (distance: number) => void;
}

export function no3yAnswering(
  listRef: ListRef,
  rowId: string,
  cards: () => ForkHeldCards,
): No3yAnswering {
  const isThis = (hold: Hold | null) => hold?.listRef === listRef && hold.rowId === rowId;
  const holds = () => isThis(held);
  return {
    touch: () => begin(listRef, rowId, cards),
    leave: () => {
      if (holds()) leave();
    },
    typing: (next) => {
      if (next && !holds()) begin(listRef, rowId, cards);
      if (!holds()) return;
      typing = next;
      if (next) clearTimeout(leaving);
      else leave();
    },
    sending: () => {
      const sentAt = touches;
      return () => {
        if (touches !== sentAt || !isThis(held ?? paused)) return;
        const hold = release();
        if (hold !== null) settle(hold);
      };
    },
    reveal: (distance) => {
      const list = listRef.current;
      if (list === null || !holds()) return;
      void list
        .scrollToOffset({ offset: list.getState().scroll + distance, animated: true })
        .then(() => {
          if (holds()) listRef.current?.anchorVisibleContent({ key: rowId });
        });
    },
  };
}

/** The reader scrolled the feed, which ends its hold where they are. */
export function releaseNo3yAnswering(listRef: ListRef) {
  if (held === null || held.listRef === listRef) release();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The hold on this feed's cards while it shows `dataKey`, or null. */
export function useNo3yAnsweringHold(
  listRef: ListRef,
  dataKey: string,
): Pick<Hold, "rowId" | "cards"> | null {
  return useSyncExternalStore(subscribe, () =>
    held?.listRef === listRef && held.dataKey === dataKey ? held : null,
  );
}
