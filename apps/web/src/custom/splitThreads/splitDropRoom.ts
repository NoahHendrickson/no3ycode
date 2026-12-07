/**
 * The room a lone chat makes for a card held over it — see
 * `.fork/customizations.yaml#fork-split-threads`.
 *
 * It slides, never reflows, however long its transcript. Styled on the few elements that move: a
 * variable or a broad selector above the transcript would restyle it all.
 */
import { paneRootAt } from "./splitMorph";
import type { SplitSide } from "./splitThreadPairs";

export const CHAT_FRAME_SELECTOR = '[data-slot="sidebar-inset"]';
/** On the chat's frame: the side it has made room on. */
const ROOM_ATTRIBUTE = "data-fork-split-room";
/** The share of the chat a hovering card opens: the transcript still fits beside it unwrapped. */
const ROOM_SHARE = 0.29;
export const ROOM_MS = 360;
const COLUMN_GUTTER = 24;

export const roomWidth = (paneWidth: number) => paneWidth * ROOM_SHARE;

const clipTo = (edges: string) => `inset(${edges} round var(--radius-xl))`;

interface Move {
  readonly element: HTMLElement;
  readonly style: "clipPath" | "translate";
  readonly rest: string;
  readonly open: string;
}

/** How far the transcript slides for the room: centred in what is left of the chat, unless that
    would cut off where its lines start (a narrow chat, or one beside its open panel). */
function slideFor(canvas: HTMLElement, side: SplitSide, paneWidth: number, room: number): number {
  const column = canvas.querySelector("[data-chat-composer-stack]");
  const margin = column
    ? column.getBoundingClientRect().x - canvas.getBoundingClientRect().x - COLUMN_GUTTER
    : Infinity;
  if (side === "left") return Math.max(room / 2, room - margin);
  const covered = Math.max(0, canvas.offsetWidth - (paneWidth - room));
  return -Math.min(covered / 2, Math.max(0, margin));
}

function movesFor(root: HTMLElement, side: SplitSide, paneWidth: number, room: number): Move[] {
  const left = side === "left";
  const moves: Move[] = [
    {
      element: root,
      style: "clipPath",
      rest: clipTo("0"),
      open: clipTo(left ? `0 0 0 ${room}px` : `0 ${room}px 0 0`),
    },
  ];
  const slide = (element: HTMLElement, by: number) =>
    moves.push({ element, style: "translate", rest: "0px", open: `${by}px` });
  const canvas = root.querySelector<HTMLElement>("[data-chat-canvas]");
  if (canvas) slide(canvas, slideFor(canvas, side, paneWidth, room));
  for (const element of root.querySelectorAll<HTMLElement>("[data-chat-header] > *")) {
    slide(element, left ? room : 0);
  }
  return moves;
}

export interface SplitDropRoom {
  /** Makes room on `side`; returns what closes it again. */
  readonly open: (side: SplitSide) => () => void;
  /** Takes every style off at once. */
  readonly dispose: () => void;
}

/** One drag's room. `still`: without motion. */
export function createSplitDropRoom(still: boolean): SplitDropRoom {
  // A moved element keeps its transition, and the clip that holds its own layer, until the end.
  const moved = new Map<HTMLElement, Move["style"]>();
  return {
    open: (side) => {
      const root = paneRootAt(side);
      const frame = root?.closest<HTMLElement>(CHAT_FRAME_SELECTOR);
      if (!root || !frame) return () => {};
      const pane = root.getBoundingClientRect();
      const top = pane.y - frame.getBoundingClientRect().y;
      const room = roomWidth(pane.width);
      const moves = movesFor(root, side, pane.width, room);
      for (const { element, style, rest } of moves) {
        if (moved.has(element)) continue;
        moved.set(element, style);
        element.style[style] = rest;
      }
      // The resting styles must be drawn from, not skipped over.
      void getComputedStyle(root).clipPath;
      for (const { element, style, open } of moves) {
        const property = style === "clipPath" ? "clip-path" : style;
        if (!still) element.style.transition = `${property} ${ROOM_MS}ms var(--ease-drawer)`;
        element.style[style] = open;
      }
      frame.style.backgroundPosition = `${side} 0 top ${top}px`;
      // Past the chat's rounded corners.
      frame.style.backgroundSize = `${room + 24}px 100%`;
      frame.setAttribute(ROOM_ATTRIBUTE, side);
      return () => {
        for (const { element, style, rest } of moves) element.style[style] = rest;
        frame.style.backgroundPosition = "";
        frame.style.backgroundSize = "";
        frame.removeAttribute(ROOM_ATTRIBUTE);
      };
    },
    dispose: () => {
      for (const [element, style] of moved) {
        element.style[style] = "";
        element.style.transition = "";
      }
      moved.clear();
    },
  };
}
