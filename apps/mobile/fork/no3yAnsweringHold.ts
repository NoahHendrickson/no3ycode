/**
 * Keeps a question or approval card still while the owner answers it in a project's chat — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. The Mac's forkAnsweringHold for touch:
 * a finger on the card or typing in it starts the hold, and it outlasts each tap long enough for
 * the next one. The feed stops following its end meanwhile, and returns there once answered.
 */
import type { LegendListRef } from "@legendapp/list/react-native";
import type { ForkHeldCards } from "@t3tools/client-runtime/fork-timeline-cards";
import { type RefObject, useState, useSyncExternalStore } from "react";
import { Keyboard } from "react-native";

import { readNo3yKeyboardOwner } from "./no3yKeyboardOwner";

/** How long a hold outlasts the last tap, as the Mac's does for touch. */
const TOUCH_GRACE_MS = 4000;
/** How long an answered card may take to fold: the thread's news follows the answer's reply. */
const SETTLE_MS = 3000;

interface Hold {
  /** The thread the list showed: its feed is reused across threads. */
  readonly dataKey: unknown;
  readonly rowId: string;
  /** What the cards keep: the first one touched decides, or going to a second could move it. */
  readonly cards: ForkHeldCards;
  /** The feed followed its end when the owner began. */
  readonly followed: boolean;
}

type State =
  | { readonly kind: "idle" }
  | (Hold & { readonly kind: "held"; readonly typing: boolean })
  /** The owner paused, and the feed still stands where the hold left it. */
  | (Hold & { readonly kind: "paused" })
  /** The answered card is folding. */
  | { readonly kind: "settling" };

const IDLE: State = { kind: "idle" };

/** One card's part in its feed's hold. */
export interface No3yAnswering {
  readonly rowId: string;
  readonly touch: () => void;
  readonly leave: () => void;
  readonly typing: (typing: boolean) => void;
  /** An answer is on its way; call the result once it went through, so the feed may move on. It
      stays if the owner has gone on to another question meanwhile. */
  readonly sending: () => () => void;
  /** The card left the feed, so no finger will lift from it. */
  readonly gone: () => void;
  /** Scrolls the held feed by `distance`, keeping the card held where that leaves it. */
  readonly reveal: (distance: number) => void;
}

export interface No3yAnsweringHold {
  readonly subscribe: (listener: () => void) => () => void;
  readonly state: () => State;
  readonly card: (rowId: string, cards: () => ForkHeldCards) => No3yAnswering;
  /** The reader scrolled the feed, which ends the hold where they are. */
  readonly scrolled: () => void;
  /** The reader opened something in the feed, which keeps its own place. */
  readonly disclosed: () => void;
}

/** One feed's hold, for the feed's life. */
function createNo3yAnsweringHold(listRef: RefObject<LegendListRef | null>): No3yAnsweringHold {
  /** The list while it still shows the thread `dataKey`. */
  const shown = (dataKey: unknown) => {
    const list = listRef.current;
    if (list === null) return null;
    const now = list.getState();
    return now.dataKey === dataKey ? { list, now } : null;
  };

  let state: State = IDLE;
  let leaveState = () => {};
  let leaving: ReturnType<typeof setTimeout> | undefined;
  /** Counts touches and focuses, so a late answer knows the owner went on to something else. */
  let touches = 0;
  const listeners = new Set<() => void>();

  const go = (next: State, onLeave = () => {}) => {
    clearTimeout(leaving);
    leaveState();
    leaveState = onLeave;
    state = next;
    for (const listener of listeners) listener();
  };

  const heldBy = (rowId: string) =>
    state.kind === "held" && state.rowId === rowId ? state : undefined;

  const hold = (next: Hold & { readonly typing: boolean }) => {
    // Up for the composer, the keyboard means the owner writes to the lead now.
    const keyboard = Keyboard.addListener("keyboardDidShow", () => {
      if (state.kind === "held" && readNo3yKeyboardOwner() === "composer") settle(state);
    });
    go({ ...next, kind: "held" }, () => keyboard.remove());
  };

  const begin = (rowId: string, cards: () => ForkHeldCards) => {
    touches += 1;
    const list = listRef.current;
    if (list === null) return;
    const { dataKey, isFollowingEnd } = list.getState();
    const before =
      (state.kind === "held" || state.kind === "paused") && state.dataKey === dataKey
        ? state
        : undefined;
    if (before?.kind === "held" && before.rowId === rowId) {
      clearTimeout(leaving);
      return;
    }
    // The list only anchors a row once it no longer follows its end.
    list.cancelScroll();
    list.anchorVisibleContent({ key: rowId });
    hold({
      dataKey,
      rowId,
      cards: before?.kind === "held" ? before.cards : cards(),
      followed: before?.followed === true || (before?.kind !== "held" && isFollowingEnd),
      typing: false,
    });
  };

  /** A pause leaves the feed where it is, or the question would slide away from its reader; only one
      at its end, or left past it by a card that folded, follows it again. */
  const pause = () => {
    if (state.kind !== "held") return;
    const feed = shown(state.dataKey);
    if (feed !== null && !feed.now.isAtEnd) {
      go({ ...state, kind: "paused" });
      return;
    }
    go(IDLE);
    void feed?.list.scrollToEnd({ animated: true });
  };

  /** Brings the feed to its end as the answered card folds, which can be after the answer went
      through. One that did not follow its end moves only when the fold leaves it past there: iOS
      won't. */
  const settle = ({ dataKey, followed }: Hold) => {
    const toEnd = () => {
      const feed = shown(dataKey);
      if (feed === null) return;
      const { list, now } = feed;
      const pastEnd = now.scroll > now.contentLength - now.scrollLength + 1;
      if (followed || pastEnd) void list.scrollToEnd({ animated: true });
    };
    let frame = requestAnimationFrame(toEnd);
    const unlisten = listRef.current?.getState().listen("totalSize", () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(toEnd);
    });
    const timeout = setTimeout(() => go(IDLE), SETTLE_MS);
    go({ kind: "settling" }, () => {
      clearTimeout(timeout);
      cancelAnimationFrame(frame);
      unlisten?.();
    });
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    state: () => state,
    card: (rowId, cards) => {
      const leave = () => {
        const held = heldBy(rowId);
        if (held === undefined) return;
        clearTimeout(leaving);
        if (!held.typing) leaving = setTimeout(pause, TOUCH_GRACE_MS);
      };
      return {
        rowId,
        touch: () => begin(rowId, cards),
        leave,
        typing: (typing) => {
          if (typing && heldBy(rowId) === undefined) begin(rowId, cards);
          const held = heldBy(rowId);
          if (held === undefined) return;
          if (held.typing !== typing) hold({ ...held, typing });
          if (!typing) leave();
        },
        sending: () => {
          const sentAt = touches;
          return () => {
            if (touches !== sentAt) return;
            if ((state.kind === "held" || state.kind === "paused") && state.rowId === rowId) {
              settle(state);
            }
          };
        },
        gone: () => {
          const held = heldBy(rowId);
          if (held !== undefined) settle(held);
        },
        reveal: (distance) => {
          const list = listRef.current;
          if (list === null || heldBy(rowId) === undefined) return;
          void list
            .scrollToOffset({ offset: list.getState().scroll + distance, animated: true })
            .then(() => {
              if (heldBy(rowId)) listRef.current?.anchorVisibleContent({ key: rowId });
            });
        },
      };
    },
    scrolled: () => {
      if (state.kind !== "idle") go(IDLE);
    },
    disclosed: () => {
      if (state.kind === "settling") go(IDLE);
    },
  };
}

/** The feed's hold, and what it keeps while the feed shows `dataKey`, or null. */
export function useNo3yAnsweringHold(
  listRef: RefObject<LegendListRef | null>,
  dataKey: string,
): { readonly hold: No3yAnsweringHold; readonly held: Pick<Hold, "rowId" | "cards"> | null } {
  const [hold] = useState(() => createNo3yAnsweringHold(listRef));
  const held = useSyncExternalStore(hold.subscribe, () => {
    const state = hold.state();
    return state.kind === "held" && state.dataKey === dataKey ? state : null;
  });
  return { hold, held };
}
