/**
 * Drag a sidebar card or a collapsed thread tab onto another, or onto the chat,
 * to split them — see `.fork/customizations.yaml#fork-split-threads`.
 *
 * A pointer gesture rather than native drag and drop: the carried card is live
 * DOM, so it can follow the pointer, settle into a target and fly home. Only a
 * mouse press off the row's own controls starts one, which keeps it clear of
 * the settle sweep, touch's long-press menu, file drops, link drags and the
 * pinned block's dnd-kit sorting (pinned cards are neither sources nor targets).
 *
 * While a drag runs, one frame loop owns everything it draws and React renders
 * nothing: the pointer handler only records where the pointer is.
 */
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { msg } from "gt-react";
import { useLayoutEffect, type PointerEvent as ReactPointerEvent } from "react";
import { create } from "zustand";

import { m } from "~/i18n/messages";

import {
  PAIR_SELECTOR,
  finishSplitMorph,
  morphSplitPairs,
  paneRootAt,
  type SplitSide,
} from "./splitMorph";
import { useSplitThreadStore } from "./splitThreadStore";

const ITEM_ATTRIBUTE = "data-fork-split-item";
const LIST_ATTRIBUTE = "data-fork-split-drop-list";
const DROP_TARGET_ATTRIBUTE = "data-fork-split-drop-target";
/** On the paired card a drop would push out. */
const DROP_OVER_ATTRIBUTE = "data-fork-split-drop-over";
const DRAGGING_ATTRIBUTE = "data-fork-split-dragging";
/** On the root until the card has landed or flown home. */
const CARRY_ATTRIBUTE = "data-fork-split-carry";
/** On the carried card: what it is over ("card", a card already in a "pair", or the "chat"). */
const OVER_ATTRIBUTE = "data-fork-split-over";
const RETURNING_ATTRIBUTE = "data-fork-split-returning";
/** Also read by sidebarPeek. */
const GRIP_ATTRIBUTE = "data-fork-split-grip";
/** On the chat's frame: the side it has made room on. */
const ROOM_ATTRIBUTE = "data-fork-split-room";
// Matched on the DOM target, not its ancestry: a portaled tooltip's link
// still bubbles its React events to the row. A row's own stretched open
// button opts back in with data-fork-split-drag-surface.
const CONTROL_SELECTOR = ":is(button, a, input):not([data-fork-split-drag-surface])";

const FRAME_SELECTOR = '[data-slot="sidebar-inset"]';

const DRAG_THRESHOLD = 5;
/** The share of the chat a hovering card opens: the transcript still fits beside it unwrapped. */
const ROOM_SHARE = 0.29;
const ROOM_INSET = 8;
const ROOM_MS = 360;
const COLUMN_GUTTER = 24;
/** The pair row's column gap (SIDEBAR_V2_CARD_ALIGNMENT.listGap). */
const PAIR_GAP = 2;
// A pass across a target does not open it. The chat's left side waits longer:
// every drag from the sidebar crosses it on the way to the right.
const DWELL_MS = 40;
const LEFT_DWELL_MS = 140;
// Picking up a card at the list's edge must not scroll it at once.
const SCROLL_DELAY_MS = 350;
const SCROLL_EDGE = 40;
const SCROLL_SPEED = 600;

interface SplitDropList {
  readonly canPair: (threadKey: string) => boolean;
  readonly openThreadKey: string | null;
  readonly openThread: (threadRef: ScopedThreadRef) => Promise<unknown> | void;
}

interface SplitDropChat {
  /** The thread each side shows; a chat on its own is on both. */
  readonly left: string;
  readonly right: string;
  readonly openThreadKey: string;
  readonly openThread: (threadRef: ScopedThreadRef) => Promise<unknown> | void;
}

const dropLists = new Map<string, SplitDropList>();
let dropChat: SplitDropChat | null = null;

/** Spread the result on the list that holds the rows: every row in it is a target. */
export function useSplitDropList(name: "sidebar" | "tabs", list: SplitDropList) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the drag's registry of drop places on the latest render
  useLayoutEffect(() => {
    dropLists.set(name, list);
    return () => void dropLists.delete(name);
  });
  return { [LIST_ATTRIBUTE]: name };
}

/** The chat as a target, or null while it takes no drop. */
export function useSplitDropChat(chat: SplitDropChat | null) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the drag's registry of drop places on the latest render
  useLayoutEffect(() => {
    // A thread kept mounted behind Settings must not clear the shown one's.
    if (chat === null) return;
    dropChat = chat;
    return () => {
      if (dropChat === chat) dropChat = null;
    };
  });
}

/** The thread held over a target, so its messages load before the drop opens its pane. */
export const useIncomingSplitThread = create<{ readonly ref: ScopedThreadRef | null }>()(() => ({
  ref: null,
}));

type Target =
  | {
      readonly kind: "card";
      readonly id: string;
      readonly threadKey: string;
      readonly row: HTMLElement;
      /** The card it is split with now, whose place the dragged one takes. */
      readonly partner: HTMLElement | null;
    }
  | {
      readonly kind: "chat";
      readonly id: SplitSide;
      readonly side: SplitSide;
      /** The thread that keeps the other side. */
      readonly threadKey: string;
      readonly replaces: boolean;
    };

const AXES = ["x", "y", "width", "height"] as const;
type Box = Record<(typeof AXES)[number], number>;
const ZERO: Box = { x: 0, y: 0, width: 0, height: 0 };

interface Drag {
  readonly threadKey: string;
  readonly source: HTMLElement;
  readonly home: Box;
  /** Where in the card the pointer holds it. */
  readonly grab: { readonly x: number; readonly y: number };
  readonly carried: HTMLElement;
  readonly card: HTMLElement;
  readonly hint: HTMLElement;
  readonly still: boolean;
  pointer: { x: number; y: number };
  pointerSpeed: { x: number; y: number };
  lastPointer: { x: number; y: number };
  target: Target | null;
  pending: { readonly target: Target | null; readonly since: number } | null;
  /** How far the card still is from where its state puts it, springing to zero: the pointer is
      followed exactly, and every change of target starts from what is on screen. */
  offset: Box;
  speed: Box;
  atEdgeSince: number | null;
  returningSince: number | null;
  lastFrame: number;
  frame: number;
}

let active: Drag | null = null;

const cardOf = (row: HTMLElement) =>
  row.querySelector<HTMLElement>('[data-testid="sidebar-row-card"]') ?? row;

const boxOf = (element: Element): Box => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
};

/** Within its pair's row, as laid out: a half that has moved over still ends where it did. */
const endOf = (half: HTMLElement) => half.offsetLeft + half.offsetWidth;

const roomWidth = (chat: Box) => chat.width * ROOM_SHARE;

/** Where the drag's state puts the card, before any spring. */
function restingBox(drag: Drag): Box {
  const { target } = drag;
  if (drag.returningSince !== null) {
    return drag.source.isConnected ? boxOf(cardOf(drag.source)) : drag.home;
  }
  if (target?.kind === "card") {
    if (target.partner) {
      const half = boxOf(cardOf(target.partner));
      return { ...half, x: half.x + Math.max(0, endOf(target.row) - endOf(target.partner)) };
    }
    const row = boxOf(cardOf(target.row));
    const width = (row.width - PAIR_GAP) / 2;
    return { ...row, x: row.x + width + PAIR_GAP, width };
  }
  if (target?.kind === "chat") {
    const root = paneRootAt(target.side);
    if (root) {
      const pane = boxOf(root);
      const width = target.replaces ? pane.width : roomWidth(pane);
      return {
        x: (target.side === "left" ? pane.x : pane.x + pane.width - width) + ROOM_INSET,
        y: pane.y + ROOM_INSET,
        width: width - ROOM_INSET * 2,
        height: pane.height - ROOM_INSET * 2,
      };
    }
  }
  return {
    ...drag.home,
    x: drag.pointer.x - drag.grab.x,
    y: drag.pointer.y - drag.grab.y,
  };
}

function chatTarget(drag: Drag, under: Element): Target | null {
  if (
    dropChat === null ||
    !under.closest(FRAME_SELECTOR) ||
    under.closest('[data-fork-split-pane="floating"]')
  ) {
    return null;
  }
  const { left, right } = dropChat;
  const split = left !== right;
  const rightRoot = paneRootAt("right");
  if (!rightRoot) return null;
  const pane = boxOf(rightRoot);
  // By its box, not the hit element: the room it has made is clipped away and hits the frame.
  if (drag.pointer.y < pane.y) return null;
  // Alone, the right is the larger half and the line moves away from the side that is open.
  const leftShare = drag.target?.id === "left" ? 0.45 : 0.35;
  const line = split ? pane.x : pane.x + pane.width * leftShare;
  const side = drag.pointer.x < line ? "left" : "right";
  if ((side === "left" ? left : right) === drag.threadKey) return null;
  // Dragging one pane's own thread across swaps the two.
  const other = side === "left" ? right : left;
  const threadKey = other === drag.threadKey ? (side === "left" ? left : right) : other;
  return { kind: "chat", id: side, side, threadKey, replaces: split };
}

/** Two rows can show one thread: its card in the peeking sidebar and its tab. */
const sameTarget = (a: Target | null, b: Target | null) =>
  a?.id === b?.id && (a?.kind === "card" ? a.row : null) === (b?.kind === "card" ? b.row : null);

function targetUnder(drag: Drag): Target | null {
  const under = document.elementFromPoint(drag.pointer.x, drag.pointer.y);
  const pair = under?.closest<HTMLElement>(PAIR_SELECTOR);
  const [first, second] = pair?.querySelectorAll<HTMLElement>(`[${ITEM_ATTRIBUTE}]`) ?? [];
  // A pair's half by where it is laid out, not by the hit: the one held over may have moved.
  const row =
    pair && first && second
      ? drag.pointer.x < boxOf(pair).x + second.offsetLeft
        ? first
        : second
      : under?.closest<HTMLElement>(`[${ITEM_ATTRIBUTE}]`);
  const list = row?.closest(`[${LIST_ATTRIBUTE}]`)?.getAttribute(LIST_ATTRIBUTE);
  if (row && list) {
    const threadKey = row.getAttribute(ITEM_ATTRIBUTE) ?? "";
    if (threadKey === drag.threadKey || !dropLists.get(list)?.canPair(threadKey)) return null;
    const partner = (row === first ? second : first) ?? null;
    return { kind: "card", id: threadKey, threadKey, row, partner };
  }
  return under ? chatTarget(drag, under) : null;
}

let moveHalfBack = () => {};

/** The card dropped on always takes the left, so a pair's right half moves over to show it. */
function moveHalfLeft(row: HTMLElement, partner: HTMLElement) {
  const by = partner.offsetLeft - row.offsetLeft;
  if (by >= 0) return;
  // A tab pair's halves can differ in width.
  const divider = pairHostOf(row).querySelector<HTMLElement>("[data-fork-split-tab-divider]");
  row.style.translate = `${by}px`;
  if (divider) divider.style.translate = `${row.offsetWidth - partner.offsetWidth}px`;
  moveHalfBack = () => {
    row.style.translate = "";
    if (divider) divider.style.translate = "";
    moveHalfBack = () => {};
  };
}

function clearTargetMarks() {
  closeRoom();
  moveHalfBack();
  for (const attribute of [DROP_TARGET_ATTRIBUTE, DROP_OVER_ATTRIBUTE]) {
    document
      .querySelectorAll(`[${attribute}]`)
      .forEach((element) => element.removeAttribute(attribute));
  }
}

function hintFor(target: Target & { readonly kind: "chat" }): string {
  if (target.replaces) return m(msg("Open here"));
  return target.side === "left" ? m(msg("Open on the left")) : m(msg("Open on the right"));
}

/** Runs `change` and springs the card from where it is to where the change puts it. */
function moveSmoothly(drag: Drag, change: () => void) {
  const before = restingBox(drag);
  change();
  const after = restingBox(drag);
  for (const axis of AXES) drag.offset[axis] += before[axis] - after[axis];
}

/** How far the transcript slides for the room: centred in what is left of the chat, unless that
    would cut off where its lines start (a narrow chat, or one beside its open panel). */
function slideFor(canvas: HTMLElement, side: SplitSide, paneWidth: number, room: number): number {
  const column = canvas.querySelector("[data-chat-composer-stack]");
  const margin = column ? boxOf(column).x - boxOf(canvas).x - COLUMN_GUTTER : Infinity;
  if (side === "left") return Math.max(room / 2, room - margin);
  const covered = Math.max(0, canvas.offsetWidth - (paneWidth - room));
  return -Math.min(covered / 2, Math.max(0, margin));
}

let closeRoom = () => {};
/** What the drag has moved aside: its transition, and the clip that holds its own layer, stay on
    until the drag ends. */
const movedAside = new Map<HTMLElement, "clipPath" | "translate">();

/** The chat makes room by sliding, never reflowing, however long its transcript. Styled on the few
    elements that move: a variable or a broad selector above the transcript would restyle it all. */
function openRoom(side: SplitSide, still: boolean) {
  const root = paneRootAt(side);
  const frame = root?.closest<HTMLElement>(FRAME_SELECTOR);
  if (!root || !frame) return;
  const pane = boxOf(root);
  const top = pane.y - boxOf(frame).y;
  const room = roomWidth(pane);
  const left = side === "left";
  const canvas = root.querySelector<HTMLElement>("[data-chat-canvas]");
  const header = [...root.querySelectorAll<HTMLElement>("[data-chat-header] > *")];
  const moves = [
    {
      element: root,
      style: "clipPath",
      rest: clipTo("0"),
      open: clipTo(left ? `0 0 0 ${room}px` : `0 ${room}px 0 0`),
    },
    ...(canvas
      ? [
          {
            element: canvas,
            style: "translate",
            rest: "0px",
            open: `${slideFor(canvas, side, pane.width, room)}px`,
          } as const,
        ]
      : []),
    ...header.map(
      (element) =>
        ({ element, style: "translate", rest: "0px", open: left ? `${room}px` : "0px" }) as const,
    ),
  ] as const;
  for (const { element, style, rest } of moves) {
    if (movedAside.has(element)) continue;
    movedAside.set(element, style);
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
  closeRoom = () => {
    for (const { element, style, rest } of moves) element.style[style] = rest;
    frame.style.backgroundPosition = "";
    frame.style.backgroundSize = "";
    frame.removeAttribute(ROOM_ATTRIBUTE);
    closeRoom = () => {};
  };
}

const clipTo = (edges: string) => `inset(${edges} round var(--radius-xl))`;

function clearMovedAside() {
  for (const [element, style] of movedAside) {
    element.style[style] = "";
    element.style.transition = "";
  }
  movedAside.clear();
}

/** The element that is, or will become, the pair's row. */
const pairHostOf = (row: HTMLElement) => row.closest<HTMLElement>(PAIR_SELECTOR) ?? row;

function aimAt(drag: Drag, target: Target | null) {
  if (sameTarget(target, drag.target)) return;
  moveSmoothly(drag, () => {
    clearTargetMarks();
    drag.target = target;
    drag.carried.setAttribute(
      OVER_ATTRIBUTE,
      target?.kind === "card" && target.partner ? "pair" : (target?.kind ?? ""),
    );
    if (target?.kind === "card") {
      pairHostOf(target.row).setAttribute(DROP_TARGET_ATTRIBUTE, "");
      if (target.partner) {
        target.partner.setAttribute(DROP_OVER_ATTRIBUTE, "");
        moveHalfLeft(target.row, target.partner);
      }
    }
    if (target?.kind === "chat") {
      drag.hint.textContent = hintFor(target);
      if (!target.replaces) openRoom(target.side, drag.still);
    }
    if (target) useIncomingSplitThread.setState({ ref: parseScopedThreadKey(drag.threadKey) });
  });
}

function scrollListAtEdge(drag: Drag, seconds: number) {
  const scroller = drag.source.closest('[data-slot="scroll-area-viewport"]');
  if (!scroller) return;
  const box = boxOf(scroller);
  const { x, y } = drag.pointer;
  const above = box.y + SCROLL_EDGE - y;
  const below = y - (box.y + box.height - SCROLL_EDGE);
  const depth = above > 0 ? -above : Math.max(0, below);
  if (depth === 0 || x < box.x || x > box.x + box.width) {
    drag.atEdgeSince = null;
    return;
  }
  drag.atEdgeSince ??= drag.lastFrame;
  if (drag.lastFrame - drag.atEdgeSince < SCROLL_DELAY_MS) return;
  scroller.scrollTop += Math.max(-1, Math.min(1, depth / SCROLL_EDGE)) * SCROLL_SPEED * seconds;
}

/** One critically damped step towards zero; true while it still shows. */
function settle(drag: Drag, seconds: number): boolean {
  if (drag.still) {
    drag.offset = { ...ZERO };
    return false;
  }
  const omega = (2 * Math.PI) / (drag.target?.kind === "chat" ? 0.36 : 0.26);
  const decay = Math.exp(-omega * seconds);
  let moving = false;
  for (const axis of AXES) {
    const from = drag.offset[axis];
    const push = drag.speed[axis] + omega * from;
    drag.offset[axis] = (from + push * seconds) * decay;
    drag.speed[axis] = (drag.speed[axis] - omega * push * seconds) * decay;
    moving ||= Math.abs(drag.offset[axis]) > 0.5 || Math.abs(drag.speed[axis]) > 10;
  }
  return moving;
}

function drawFrame(now: number) {
  const drag = active;
  if (drag === null) return;
  const seconds = Math.min(0.032, Math.max(0.001, (now - drag.lastFrame) / 1000));
  drag.lastFrame = now;
  if (drag.returningSince === null) {
    for (const axis of ["x", "y"] as const) {
      const speed = (drag.pointer[axis] - drag.lastPointer[axis]) / seconds;
      drag.pointerSpeed[axis] += (speed - drag.pointerSpeed[axis]) * 0.4;
    }
    drag.lastPointer = drag.pointer;
    scrollListAtEdge(drag, seconds);
    const target = targetUnder(drag);
    if (sameTarget(target, drag.target)) drag.pending = null;
    else if (drag.pending === null || !sameTarget(target, drag.pending.target)) {
      drag.pending = { target, since: now };
    }
    const dwell = target?.id === "left" ? LEFT_DWELL_MS : DWELL_MS;
    if (drag.pending !== null && now - drag.pending.since >= dwell) {
      drag.pending = null;
      aimAt(drag, target);
    }
  }
  const moving = settle(drag, seconds);
  const box = restingBox(drag);
  for (const axis of AXES) box[axis] += drag.offset[axis];
  drag.carried.style.transform = `translate(${box.x}px, ${box.y}px)`;
  drag.card.style.width = `${Math.max(0, box.width)}px`;
  drag.card.style.height = `${Math.max(0, box.height)}px`;
  const { returningSince } = drag;
  if (returningSince !== null && !moving && (drag.still || now - returningSince > ROOM_MS)) {
    endDrag(drag);
    return;
  }
  drag.frame = requestAnimationFrame(drawFrame);
}

/** Takes everything the drag drew off the page at once. */
function endDrag(drag: Drag) {
  if (active !== drag) return;
  active = null;
  cancelAnimationFrame(drag.frame);
  clearTargetMarks();
  clearMovedAside();
  drag.source.removeAttribute(DRAGGING_ATTRIBUTE);
  drag.carried.remove();
  document.documentElement.removeAttribute(CARRY_ATTRIBUTE);
  useIncomingSplitThread.setState({ ref: null });
}

/** A copy of the row's card in the top layer, but inside its list, so it reads the row's tokens. */
function copyCard(source: HTMLElement) {
  const surface = cardOf(source);
  const card = surface.cloneNode(true) as HTMLElement;
  // A free card, not the open row joined to its panel or the row a hover card hangs from.
  for (const attribute of ["aria-current", "data-active", "data-popup-open", ITEM_ATTRIBUTE]) {
    card.removeAttribute(attribute);
  }
  // In pixels, so a pill's corners stay a row's while its box grows.
  const radius = Number.parseFloat(getComputedStyle(surface).borderTopLeftRadius) || 0;
  card.style.borderRadius = `${Math.min(radius, surface.offsetHeight / 2)}px`;
  card.style.minWidth = "0";
  const title = document.createElement("span");
  title.textContent = surface.querySelector(".sr-only")?.textContent ?? "";
  const hint = document.createElement("span");
  const label = document.createElement("div");
  label.setAttribute("data-fork-split-carried-label", "");
  label.append(title, hint);
  card.append(label);
  const carried = document.createElement("div");
  carried.setAttribute("data-fork-split-carried", "");
  carried.setAttribute("aria-hidden", "true");
  carried.popover = "manual";
  carried.inert = true;
  const divider = document.createElement("span");
  divider.setAttribute("data-fork-split-carried-divider", "");
  carried.append(divider, card);
  (source.closest(`[${LIST_ATTRIBUTE}]`) ?? document.body).parentElement?.append(carried);
  carried.showPopover();
  return { carried, card, hint };
}

function pickUp(source: HTMLElement, threadKey: string, press: PointerEvent): Drag {
  if (active) endDrag(active);
  finishSplitMorph();
  // The press focused the row; an Escape would make that focus visible and open its hover card.
  if (source.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  const home = boxOf(cardOf(source));
  const at = { x: press.clientX, y: press.clientY };
  const drag: Drag = {
    threadKey,
    source,
    home,
    grab: { x: at.x - home.x, y: at.y - home.y },
    ...copyCard(source),
    still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    pointer: at,
    pointerSpeed: { x: 0, y: 0 },
    lastPointer: at,
    target: null,
    pending: null,
    offset: { ...ZERO },
    speed: { ...ZERO },
    atEdgeSince: null,
    returningSince: null,
    lastFrame: performance.now(),
    frame: requestAnimationFrame(drawFrame),
  };
  active = drag;
  source.setAttribute(DRAGGING_ATTRIBUTE, "");
  document.documentElement.setAttribute(CARRY_ATTRIBUTE, "");
  return drag;
}

function flyHome(drag: Drag) {
  aimAt(drag, null);
  moveSmoothly(drag, () => {
    drag.returningSince = performance.now();
  });
  drag.speed.x += drag.pointerSpeed.x;
  drag.speed.y += drag.pointerSpeed.y;
  drag.carried.setAttribute(RETURNING_ATTRIBUTE, "");
}

/** How the open panes change: the workspace that stays, and the side the other arrives on. */
function paneMove(target: Target, draggedKey: string) {
  if (dropChat === null) return null;
  const { left, right } = dropChat;
  const open = [left, right];
  // A card dropped on takes the left pane, so the open thread dragged onto one moves over for it.
  const staying = open.includes(target.threadKey)
    ? target.threadKey
    : open.includes(draggedKey)
      ? draggedKey
      : null;
  const root = staying === null ? null : paneRootAt(staying === left ? "left" : "right");
  if (root === null) return null;
  const side: SplitSide =
    target.kind === "chat" ? target.side : staying === draggedKey ? "left" : "right";
  return { staying: root, side };
}

/** The card dropped on keeps the left pane; on the chat, the dragged thread takes the side it
    was held over. It opens unless the route already shows one of the two. */
function drop(drag: Drag) {
  // A quick release counts where it lands, dwell or not.
  aimAt(drag, targetUnder(drag));
  const { target } = drag;
  const dragged = parseScopedThreadKey(drag.threadKey);
  const other = target === null ? null : parseScopedThreadKey(target.threadKey);
  const list = target?.kind === "card" && target.row.closest(`[${LIST_ATTRIBUTE}]`);
  const place = list ? dropLists.get(list.getAttribute(LIST_ATTRIBUTE) ?? "") : dropChat;
  if (!target || !dragged || !other || !place) {
    flyHome(drag);
    return;
  }
  cancelAnimationFrame(drag.frame);
  const side = target.kind === "chat" ? target.side : "right";
  const [left, right] = side === "left" ? [dragged, other] : [other, dragged];
  morphSplitPairs(
    [left, right],
    () => {
      endDrag(drag);
      useSplitThreadStore.getState().pair(left, right);
      const shown = [drag.threadKey, target.threadKey];
      return place.openThreadKey !== null && shown.includes(place.openThreadKey)
        ? undefined
        : place.openThread(dragged);
    },
    {
      into: target.kind,
      card: drag.card,
      joins: target.threadKey,
      panes: paneMove(target, drag.threadKey),
    },
  );
}

/** The release of a drag is not a click on whatever is under it, however long after an Escape it
    comes. A click from the keyboard (detail 0) is never that release. */
function swallowClick() {
  const abort = new AbortController();
  const options = { capture: true, signal: abort.signal };
  window.addEventListener("pointerdown", () => abort.abort(), options);
  window.addEventListener(
    "click",
    (event) => {
      if (event.detail === 0) return;
      abort.abort();
      event.preventDefault();
      event.stopPropagation();
    },
    options,
  );
}

function watchPress(source: HTMLElement, threadKey: string, press: PointerEvent) {
  const abort = new AbortController();
  const options = { capture: true, signal: abort.signal };
  let drag: Drag | null = null;
  // Holds the pointer, so nothing under it hovers and frames pass moves on, and the cursor: set
  // on the root, either would restyle the page.
  const grip = document.createElement("div");
  grip.setAttribute(GRIP_ATTRIBUTE, "");
  const release = (finish: (drag: Drag) => void) => {
    abort.abort();
    grip.remove();
    if (drag === null || drag !== active) return;
    swallowClick();
    finish(drag);
  };
  window.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerId !== press.pointerId) return;
      // The button came up where the page could not see it (a native menu, another window).
      if ((event.buttons & 1) === 0) {
        release(flyHome);
        return;
      }
      if (drag === null) {
        const travel = Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY);
        if (travel < DRAG_THRESHOLD) return;
        drag = pickUp(source, threadKey, press);
        document.body.append(grip);
        grip.setPointerCapture(press.pointerId);
      }
      drag.pointer = { x: event.clientX, y: event.clientY };
    },
    options,
  );
  window.addEventListener(
    "pointerup",
    (event) => {
      if (event.pointerId !== press.pointerId) return;
      if (drag) drag.pointer = { x: event.clientX, y: event.clientY };
      release(drop);
    },
    options,
  );
  window.addEventListener("pointercancel", () => release(flyHome), options);
  // Captured, so a control losing focus passes through here too.
  window.addEventListener("blur", (event) => event.target === window && release(flyHome), options);
  window.addEventListener("selectstart", (event) => event.preventDefault(), options);
  window.addEventListener("dragstart", (event) => event.preventDefault(), options);
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || drag === null) return;
      event.preventDefault();
      event.stopPropagation();
      release(flyHome);
    },
    options,
  );
}

export function splitThreadDragSourceProps(threadKey: string, enabled: boolean) {
  return {
    [ITEM_ATTRIBUTE]: threadKey,
    onPointerDownCapture: (event: ReactPointerEvent<HTMLElement>) => {
      // Control-click is the context menu on a Mac.
      if (!enabled || event.pointerType !== "mouse" || event.button !== 0 || event.ctrlKey) return;
      if (event.target instanceof Element && event.target.closest(CONTROL_SELECTOR)) return;
      watchPress(event.currentTarget, threadKey, event.nativeEvent);
    },
  };
}
