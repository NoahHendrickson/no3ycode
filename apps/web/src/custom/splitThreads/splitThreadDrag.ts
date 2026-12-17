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

import { CHAT_FRAME_SELECTOR, ROOM_MS, createSplitDropRoom, roomWidth } from "./splitDropRoom";
import type { SplitDropRoom } from "./splitDropRoom";
import { PAIR_SELECTOR, finishSplitMorph, morphSplitPairs, paneRootAt } from "./splitMorph";
import { discardDisplacedDraft } from "./splitPaneNavigation";
import {
  findSplitPair,
  planSplitDrop,
  sameSplitDropPlan,
  type SplitDropPlan,
  type SplitSide,
} from "./splitThreadPairs";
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
// A row's own stretched open button opts back in with data-fork-split-drag-surface.
const CONTROL_SELECTOR = ":is(button, a, input):not([data-fork-split-drag-surface])";

const DRAG_THRESHOLD = 5;
const ROOM_INSET = 8;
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

interface SplitDropPlace {
  readonly openThreadKey: string | null;
  readonly openThread: (threadRef: ScopedThreadRef, replace: boolean) => Promise<unknown>;
}

interface SplitDropList extends SplitDropPlace {
  readonly canPair: (threadKey: string) => boolean;
}

interface SplitDropChat extends SplitDropPlace {
  /** The thread each side shows; a chat on its own is on both. */
  readonly left: string;
  readonly right: string;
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

interface CardTarget {
  readonly kind: "card";
  readonly plan: SplitDropPlan;
  readonly place: SplitDropPlace;
  readonly row: HTMLElement;
  /** The card it is split with now, whose place the dragged one takes. */
  readonly partner: HTMLElement | null;
}

interface ChatTarget {
  readonly kind: "chat";
  readonly plan: SplitDropPlan;
  readonly place: SplitDropPlace;
  readonly side: SplitSide;
}

type Target = CardTarget | ChatTarget;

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
  readonly room: SplitDropRoom;
  pointer: { x: number; y: number };
  pointerSpeed: { x: number; y: number };
  lastPointer: { x: number; y: number };
  target: Target | null;
  /** Undoes what the page shows for the target. */
  hideTarget: () => void;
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
      const width = target.plan.replaces ? pane.width : roomWidth(pane.width);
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

const isLeftOfChat = (target: Target | null) => target?.kind === "chat" && target.side === "left";

function chatTarget(drag: Drag, under: Element): Target | null {
  if (
    dropChat === null ||
    !under.closest(CHAT_FRAME_SELECTOR) ||
    under.closest('[data-fork-split-pane="floating"]')
  ) {
    return null;
  }
  const split = dropChat.left !== dropChat.right;
  const rightRoot = paneRootAt("right");
  if (!rightRoot) return null;
  const pane = boxOf(rightRoot);
  // By its box, not the hit element: the room it has made is clipped away and hits the frame.
  if (drag.pointer.y < pane.y) return null;
  // Alone, the right is the larger half and the line moves away from the side that is open.
  const leftShare = isLeftOfChat(drag.target) ? 0.45 : 0.35;
  const line = split ? pane.x : pane.x + pane.width * leftShare;
  const side = drag.pointer.x < line ? "left" : "right";
  const plan = planSplitDrop(dropChat, drag.threadKey, { side });
  return plan && { kind: "chat", plan, place: dropChat, side };
}

/** By what the drop would do, since the chat can change thread under the card, and by row: a
    thread's card in the peeking sidebar and its tab are two. */
function sameTarget(a: Target | null, b: Target | null): boolean {
  if (a === null || b === null) return a === b;
  if (!sameSplitDropPlan(a.plan, b.plan)) return false;
  return a.kind === "card" ? b.kind === "card" && a.row === b.row : b.kind === "chat";
}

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
    const card = row.getAttribute(ITEM_ATTRIBUTE) ?? "";
    const place = dropLists.get(list);
    const plan = place?.canPair(card) ? planSplitDrop(dropChat, drag.threadKey, { card }) : null;
    const partner = (row === first ? second : first) ?? null;
    return place && plan ? { kind: "card", plan, place, row, partner } : null;
  }
  return under ? chatTarget(drag, under) : null;
}

/** The card dropped on always takes the left, so a pair's right half moves over to show it.
    Returns what moves it back. */
function moveHalfLeft(row: HTMLElement, partner: HTMLElement): () => void {
  const by = partner.offsetLeft - row.offsetLeft;
  if (by >= 0) return () => {};
  // A tab pair's halves can differ in width.
  const divider = pairHostOf(row).querySelector<HTMLElement>("[data-fork-split-tab-divider]");
  row.style.translate = `${by}px`;
  if (divider) divider.style.translate = `${row.offsetWidth - partner.offsetWidth}px`;
  return () => {
    row.style.translate = "";
    if (divider) divider.style.translate = "";
  };
}

function hintFor({ plan, side }: ChatTarget): string {
  if (plan.replaces) return m(msg("Open here"));
  return side === "left" ? m(msg("Open on the left")) : m(msg("Open on the right"));
}

/** Runs `change` and springs the card from where it is to where the change puts it. */
function moveSmoothly(drag: Drag, change: () => void) {
  const before = restingBox(drag);
  change();
  const after = restingBox(drag);
  for (const axis of AXES) drag.offset[axis] += before[axis] - after[axis];
}

/** The element that is, or will become, the pair's row. */
const pairHostOf = (row: HTMLElement) => row.closest<HTMLElement>(PAIR_SELECTOR) ?? row;

function showCardTarget({ row, partner }: CardTarget): () => void {
  const host = pairHostOf(row);
  host.setAttribute(DROP_TARGET_ATTRIBUTE, "");
  partner?.setAttribute(DROP_OVER_ATTRIBUTE, "");
  const moveBack = partner ? moveHalfLeft(row, partner) : null;
  return () => {
    host.removeAttribute(DROP_TARGET_ATTRIBUTE);
    partner?.removeAttribute(DROP_OVER_ATTRIBUTE);
    moveBack?.();
  };
}

function showChatTarget(drag: Drag, target: ChatTarget): () => void {
  drag.hint.textContent = hintFor(target);
  return target.plan.replaces ? () => {} : drag.room.open(target.side);
}

function aimAt(drag: Drag, target: Target | null) {
  if (sameTarget(target, drag.target)) return;
  moveSmoothly(drag, () => {
    drag.hideTarget();
    drag.hideTarget = () => {};
    drag.target = target;
    drag.carried.setAttribute(
      OVER_ATTRIBUTE,
      target?.kind === "card" && target.partner ? "pair" : (target?.kind ?? ""),
    );
    if (target === null) return;
    drag.hideTarget =
      target.kind === "card" ? showCardTarget(target) : showChatTarget(drag, target);
    useIncomingSplitThread.setState({ ref: parseScopedThreadKey(drag.threadKey) });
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
    const dwell = isLeftOfChat(target) ? LEFT_DWELL_MS : DWELL_MS;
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
  drag.hideTarget();
  drag.room.dispose();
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

function pickUp(source: HTMLElement, threadKey: string, press: PointerEvent, origin?: Box): Drag {
  if (active) endDrag(active);
  finishSplitMorph();
  // The press focused the row; an Escape would make that focus visible and open its hover card.
  if (source.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  const home = origin ?? boxOf(cardOf(source));
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const at = { x: press.clientX, y: press.clientY };
  const drag: Drag = {
    threadKey,
    source,
    home,
    grab: { x: at.x - home.x, y: at.y - home.y },
    ...copyCard(source),
    still,
    room: createSplitDropRoom(still),
    pointer: at,
    pointerSpeed: { x: 0, y: 0 },
    lastPointer: at,
    target: null,
    hideTarget: () => {},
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

interface PairRefs {
  readonly left: ScopedThreadRef;
  readonly right: ScopedThreadRef;
}

/** Makes the pair and opens the dragged thread, unless the route already shows one of the two. */
function commitDrop({ plan, place }: Target, draggedKey: string, refs: PairRefs) {
  const { left, right } = refs;
  const dragged = plan.left === draggedKey ? left : right;
  const joined = plan.left === draggedKey ? right : left;
  const displaced = plan.displaced === null ? null : parseScopedThreadKey(plan.displaced);
  const pair = () => {
    const store = useSplitThreadStore.getState();
    const ratio = plan.replaces ? findSplitPair(store.pairs, joined)?.ratio : undefined;
    store.pair(left, right, ratio);
  };
  const discardDisplaced = () => {
    if (displaced) discardDisplacedDraft(displaced);
  };
  if (place.openThreadKey === plan.left || place.openThreadKey === plan.right) {
    pair();
    discardDisplaced();
    return undefined;
  }
  if (plan.staying === null) {
    pair();
    return place.openThread(dragged, false);
  }
  // The route is on the pane that goes. It moves to the one that stays first: alone on the route
  // for even a render, the old thread would unmount the other.
  const open = async () => {
    await place.openThread(plan.staying === draggedKey ? dragged : joined, false);
    pair();
    if (plan.staying !== draggedKey) await place.openThread(dragged, true);
    discardDisplaced();
  };
  return open();
}

function drop(drag: Drag) {
  // A quick release counts where it lands, dwell or not.
  const target = targetUnder(drag);
  aimAt(drag, target);
  const left = target && parseScopedThreadKey(target.plan.left);
  const right = target && parseScopedThreadKey(target.plan.right);
  if (!target || !left || !right) {
    flyHome(drag);
    return;
  }
  cancelAnimationFrame(drag.frame);
  const { plan } = target;
  const staying = plan.stayingSide && paneRootAt(plan.stayingSide);
  morphSplitPairs(
    [left, right],
    () => {
      endDrag(drag);
      return commitDrop(target, drag.threadKey, { left, right });
    },
    {
      into: target.kind,
      card: drag.card,
      joins: plan.joins,
      panes: staying && { staying, side: plan.incoming },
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

// Portaled menus still bubble through the row. Its own controls handle their presses too.
export function isSplitDragSurface({ currentTarget, target }: ReactPointerEvent<HTMLElement>) {
  return (
    target instanceof Element && currentTarget.contains(target) && !target.closest(CONTROL_SELECTOR)
  );
}

/** The Projects sensor owns the whole press. Borrow the split preview only outside its section. */
export function projectSplitDrag(
  press: Event,
  threadKey: string,
  setSplitting: (value: boolean) => void,
) {
  if (
    !(press instanceof PointerEvent) ||
    press.pointerType !== "mouse" ||
    !(press.target instanceof Element)
  ) {
    return null;
  }
  const source = press.target.closest<HTMLElement>(`[${ITEM_ATTRIBUTE}]`);
  const section = source?.closest("[data-fork-sprints-row]");
  if (!source || !section) return null;
  // Measure before sorting translates the card or its expanded group away from the press.
  const home = boxOf(cardOf(source));
  let drag: Drag | null = null;
  const reset = () => {
    if (!drag) return;
    endDrag(drag);
    drag = null;
    setSplitting(false);
  };
  const move = (point: Drag["pointer"]) => {
    const { left, right, top, bottom } = section.getBoundingClientRect();
    if (point.x >= left && point.x <= right && point.y >= top && point.y <= bottom) {
      reset();
      return false;
    }
    if (!drag) {
      drag = pickUp(source, threadKey, press, home);
      setSplitting(true);
    }
    drag.pointer = point;
    return true;
  };
  return {
    move,
    reset,
    release(point: Drag["pointer"]) {
      if (!move(point) || !drag) return false;
      drop(drag);
      drag = null;
      setSplitting(false);
      return true;
    },
  };
}

export function splitThreadDragSourceProps(threadKey: string, enabled: boolean) {
  return {
    [ITEM_ATTRIBUTE]: threadKey,
    onPointerDownCapture: (event: ReactPointerEvent<HTMLElement>) => {
      // Control-click is the context menu on a Mac.
      if (!enabled || event.pointerType !== "mouse" || event.button !== 0 || event.ctrlKey) return;
      if (!isSplitDragSurface(event)) return;
      watchPress(event.currentTarget, threadKey, event.nativeEvent);
    },
  };
}
