import type { ContextMenuItem, ContextMenuSource } from "@t3tools/contracts/ipc";
import { type M, mSource, msg } from "gt-react";

import { trackSafePolygon, type SafePolygonSide } from "./lib/safePolygon";
import { focusedThreadPopout } from "./threadPopoutStore";
/* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
import {
  type ContextMenuIconSlot,
  hasContextMenuIcon,
  renderContextMenuIcons,
} from "./custom/contextMenuIcons";
import {
  forcedColorsHighlightClassName,
  menuPopupClassName,
  menuRowClassName,
  menuRowStateClassName,
} from "./custom/menuClassNames";
import { cn } from "./lib/utils";
/* fork:end fork-popup-surface */

const SVG_NS = "http://www.w3.org/2000/svg";

const ICON_PATHS: Record<string, ReadonlyArray<{ tag: string; attrs: Record<string, string> }>> = {
  archive: [
    { tag: "rect", attrs: { width: "20", height: "5", x: "2", y: "3", rx: "1" } },
    { tag: "path", attrs: { d: "M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" } },
    { tag: "path", attrs: { d: "M10 12h4" } },
  ],
  check: [{ tag: "path", attrs: { d: "M20 6 9 17l-5-5" } }],
  timer: [
    { tag: "line", attrs: { x1: "10", x2: "14", y1: "2", y2: "2" } },
    { tag: "line", attrs: { x1: "12", x2: "15", y1: "14", y2: "11" } },
    { tag: "circle", attrs: { cx: "12", cy: "14", r: "8" } },
  ],
  "chevron-right": [{ tag: "path", attrs: { d: "m9 19 7-7-7-7" } }],
  "circle-check": [
    { tag: "circle", attrs: { cx: "12", cy: "12", r: "10" } },
    { tag: "path", attrs: { d: "m9 12 2 2 4-4" } },
  ],
  clock: [
    { tag: "path", attrs: { d: "M12 6v6l4 2" } },
    { tag: "circle", attrs: { cx: "12", cy: "12", r: "10" } },
  ],
  pencil: [
    {
      tag: "path",
      attrs: {
        d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
      },
    },
    { tag: "path", attrs: { d: "m15 5 4 4" } },
  ],
  copy: [
    { tag: "rect", attrs: { width: "14", height: "14", x: "8", y: "8", rx: "2", ry: "2" } },
    { tag: "path", attrs: { d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" } },
  ],
  folder: [
    {
      tag: "path",
      attrs: {
        d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
      },
    },
  ],
  "git-branch": [
    { tag: "line", attrs: { x1: "6", x2: "6", y1: "3", y2: "15" } },
    { tag: "circle", attrs: { cx: "18", cy: "6", r: "3" } },
    { tag: "circle", attrs: { cx: "6", cy: "18", r: "3" } },
    { tag: "path", attrs: { d: "M18 9a9 9 0 0 1-9 9" } },
  ],
  hash: [
    { tag: "line", attrs: { x1: "4", x2: "20", y1: "9", y2: "9" } },
    { tag: "line", attrs: { x1: "4", x2: "20", y1: "15", y2: "15" } },
    { tag: "line", attrs: { x1: "10", x2: "8", y1: "3", y2: "21" } },
    { tag: "line", attrs: { x1: "16", x2: "14", y1: "3", y2: "21" } },
  ],
  "list-tree": [
    { tag: "path", attrs: { d: "M21 12h-8" } },
    { tag: "path", attrs: { d: "M21 6H8" } },
    { tag: "path", attrs: { d: "M21 18h-8" } },
    { tag: "path", attrs: { d: "M3 6v4c0 1.1.9 2 2 2h3" } },
    { tag: "path", attrs: { d: "M3 10v6c0 1.1.9 2 2 2h3" } },
  ],
  "mail-open": [
    {
      tag: "path",
      attrs: {
        d: "M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0l8 6Z",
      },
    },
    { tag: "path", attrs: { d: "m22 10-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 10" } },
  ],
  "message-square": [
    {
      tag: "path",
      attrs: {
        d: "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",
      },
    },
  ],
  "message-square-plus": [
    {
      tag: "path",
      attrs: {
        d: "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",
      },
    },
    { tag: "path", attrs: { d: "M12 8v6" } },
    { tag: "path", attrs: { d: "M9 11h6" } },
  ],
  pin: [
    { tag: "path", attrs: { d: "M12 17v5" } },
    {
      tag: "path",
      attrs: {
        d: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z",
      },
    },
  ],
  "pin-off": [
    { tag: "path", attrs: { d: "M12 17v5" } },
    { tag: "path", attrs: { d: "M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89" } },
    { tag: "path", attrs: { d: "m2 2 20 20" } },
    {
      tag: "path",
      attrs: {
        d: "M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11",
      },
    },
  ],
  "refresh-cw": [
    { tag: "path", attrs: { d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" } },
    { tag: "path", attrs: { d: "M21 3v5h-5" } },
    { tag: "path", attrs: { d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" } },
    { tag: "path", attrs: { d: "M8 16H3v5" } },
  ],
  settings: [
    {
      tag: "path",
      attrs: {
        d: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
      },
    },
    { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } },
  ],
  ungroup: [
    { tag: "rect", attrs: { width: "8", height: "6", x: "5", y: "4", rx: "1" } },
    { tag: "rect", attrs: { width: "8", height: "6", x: "11", y: "14", rx: "1" } },
  ],
  "user-plus": [
    { tag: "path", attrs: { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" } },
    { tag: "circle", attrs: { cx: "9", cy: "7", r: "4" } },
    { tag: "line", attrs: { x1: "19", x2: "19", y1: "8", y2: "14" } },
    { tag: "line", attrs: { x1: "22", x2: "16", y1: "11", y2: "11" } },
  ],
  "monitor-up": [
    { tag: "path", attrs: { d: "m9 10 3-3 3 3" } },
    { tag: "path", attrs: { d: "M12 13V7" } },
    { tag: "rect", attrs: { width: "20", height: "14", x: "2", y: "3", rx: "2" } },
    { tag: "path", attrs: { d: "M12 17v4" } },
    { tag: "path", attrs: { d: "M8 21h8" } },
  ],
  "folder-plus": [
    { tag: "path", attrs: { d: "M12 10v6" } },
    { tag: "path", attrs: { d: "M9 13h6" } },
    {
      tag: "path",
      attrs: {
        d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
      },
    },
  ],
  "folder-tree": [
    {
      tag: "path",
      attrs: {
        d: "M20 10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 3h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z",
      },
    },
    {
      tag: "path",
      attrs: {
        d: "M20 21a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-2.9a1 1 0 0 1-.88-.55l-.42-.85a1 1 0 0 0-.92-.6H13a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z",
      },
    },
    { tag: "path", attrs: { d: "M3 5a2 2 0 0 0 2 2h3" } },
    { tag: "path", attrs: { d: "M3 3v13a2 2 0 0 0 2 2h3" } },
  ],
  "text-search": [
    { tag: "path", attrs: { d: "M21 5H3" } },
    { tag: "path", attrs: { d: "M10 12H3" } },
    { tag: "path", attrs: { d: "M10 19H3" } },
    { tag: "circle", attrs: { cx: "17", cy: "15", r: "3" } },
    { tag: "path", attrs: { d: "m21 19-1.9-1.9" } },
  ],
  trash: [
    { tag: "path", attrs: { d: "M3 6h18" } },
    { tag: "path", attrs: { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" } },
    { tag: "path", attrs: { d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" } },
    { tag: "line", attrs: { x1: "10", x2: "10", y1: "11", y2: "17" } },
    { tag: "line", attrs: { x1: "14", x2: "14", y1: "11", y2: "17" } },
  ],
};

function createIconElement(name: string, tone: "neutral" | "destructive"): SVGSVGElement | null {
  const paths = ICON_PATHS[name];
  if (!paths || typeof document.createElementNS !== "function") {
    return null;
  }
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("xmlns", SVG_NS);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute(
    "class",
    tone === "destructive"
      ? "size-4.5 shrink-0 sm:size-4"
      : "size-4.5 shrink-0 text-muted-foreground sm:size-4",
  );
  for (const node of paths) {
    const child = document.createElementNS(SVG_NS, node.tag);
    for (const [key, value] of Object.entries(node.attrs)) {
      child.setAttribute(key, value);
    }
    svg.appendChild(child);
  }
  return svg;
}

function clampMenuPosition(
  menu: HTMLDivElement,
  preferredLeft: number,
  preferredTop: number,
  view: Window,
) {
  const rect = menu.getBoundingClientRect();
  const left = Math.min(Math.max(4, preferredLeft), Math.max(4, view.innerWidth - rect.width - 4));
  const top = Math.min(Math.max(4, preferredTop), Math.max(4, view.innerHeight - rect.height - 4));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function isNodeWithinMenuStack(target: EventTarget | null, menuStack: readonly HTMLDivElement[]) {
  // Not `instanceof Node`: a thread pop-out's own nodes belong to its window.
  if (typeof Node !== "undefined" && target !== null && "nodeType" in target) {
    return menuStack.some((menu) => menu.contains(target as Node));
  }
  if (!target || typeof target !== "object") {
    return false;
  }

  let current: unknown = target;
  while (current && typeof current === "object") {
    if (menuStack.includes(current as HTMLDivElement)) {
      return true;
    }
    current = (current as { parent?: unknown }).parent;
  }
  return false;
}

function resolveSubmenuSide(trigger: HTMLElement, submenu: HTMLElement): SafePolygonSide {
  const triggerRect = trigger.getBoundingClientRect();
  const submenuRect = submenu.getBoundingClientRect();
  return submenuRect.left + submenuRect.width / 2 < triggerRect.left + triggerRect.width / 2
    ? "left"
    : "right";
}

interface SubmenuSafePolygon {
  readonly trigger: HTMLButtonElement;
  pendingAction: (() => void) | null;
  stop: () => void;
}

let activeContextMenuDismiss: ((restoreFocus?: boolean) => void) | null = null;

export function isContextMenuOpen(): boolean {
  return activeContextMenuDismiss !== null;
}

export function dismissContextMenu(restoreFocus = true): void {
  activeContextMenuDismiss?.(restoreFocus);
  activeContextMenuDismiss = null;
}

export function showContextMenuFallback<T extends string>(
  items: readonly ContextMenuItem<T>[],
  position?: { x: number; y: number },
  source?: ContextMenuSource,
  m: M = mSource,
  minWidth?: number,
  /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme
     The button an Inlet tab's thread menu hangs from (custom/anchoredContextMenu.ts). */
  anchor?: HTMLElement,
  /* fork:end fork-inlet-theme */
): Promise<T | null> {
  dismissContextMenu();
  return new Promise<T | null>((resolve) => {
    // A thread pop-out's chat runs in this page, so the globals name the main window.
    const popout = focusedThreadPopout();
    const view = popout?.window ?? window;
    const ownerDocument = popout?.window.document ?? document;
    let focusedElement = ownerDocument.activeElement;
    while (focusedElement?.shadowRoot?.activeElement) {
      focusedElement = focusedElement.shadowRoot.activeElement;
    }
    // Not `instanceof HTMLElement`: markup parsed in a pop-out belongs to its window.
    const previouslyFocusedElement =
      focusedElement !== null && "focus" in focusedElement ? (focusedElement as HTMLElement) : null;
    // The button that opened this menu reports it open and names it, like the app's other menus.
    const menuButton =
      previouslyFocusedElement?.getAttribute("aria-haspopup") === "menu"
        ? previouslyFocusedElement
        : null;
    const menuStack: HTMLDivElement[] = [];
    const submenuTriggerStack: Array<HTMLButtonElement | undefined> = [];
    /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
    const releaseIconsByLevel: Array<() => void> = [];
    /* fork:end fork-popup-surface */
    const safePolygonByLevel: Array<SubmenuSafePolygon | undefined> = [];
    let isDisposed = false;
    let canDismissFromPointer = false;

    const stopSafePolygonFromLevel = (minLevel: number) => {
      for (let index = minLevel; index < safePolygonByLevel.length; index += 1) {
        const guard = safePolygonByLevel[index];
        if (!guard) continue;
        safePolygonByLevel[index] = undefined;
        guard.stop();
      }
      safePolygonByLevel.length = Math.min(safePolygonByLevel.length, minLevel);
    };

    const dismiss = (restoreFocus = true) => cleanup(null, restoreFocus);

    const cleanup = (result: T | null, restoreFocus = true) => {
      if (isDisposed) {
        return;
      }
      isDisposed = true;
      stopSafePolygonFromLevel(0);
      if (activeContextMenuDismiss === dismiss) {
        activeContextMenuDismiss = null;
      }
      ownerDocument.removeEventListener("keydown", onKeyDown, true);
      ownerDocument.removeEventListener("pointerdown", onPointerDown, true);
      ownerDocument.removeEventListener("contextmenu", onContextMenu, true);
      ownerDocument.removeEventListener("focusin", onFocusIn);
      view.removeEventListener("blur", onWindowBlur);
      menuButton?.setAttribute("aria-expanded", "false");
      const shouldRestoreFocus =
        restoreFocus && isNodeWithinMenuStack(ownerDocument.activeElement, menuStack);
      for (const menu of menuStack) {
        menu.remove();
      }
      /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
      for (const releaseIcons of releaseIconsByLevel) releaseIcons();
      /* fork:end fork-popup-surface */
      if (shouldRestoreFocus && previouslyFocusedElement?.isConnected) {
        previouslyFocusedElement.focus({ preventScroll: true });
      }
      /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
      anchor?.setAttribute("aria-expanded", "false");
      /* fork:end fork-inlet-theme */
      resolve(result);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      const level = menuStack.findIndex((menu) =>
        isNodeWithinMenuStack(ownerDocument.activeElement, [menu]),
      );
      if (level < 0) return;
      const menu = menuStack[level]!;
      const buttons = [...menu.querySelectorAll<HTMLButtonElement>("button")].filter(
        (button) => !button.disabled,
      );
      const index = buttons.indexOf(ownerDocument.activeElement as HTMLButtonElement);
      let target: HTMLButtonElement | undefined;
      switch (event.key) {
        case "ArrowDown":
          target = buttons[(index + 1) % buttons.length];
          break;
        case "ArrowUp":
          target =
            buttons[(index < 0 ? buttons.length - 1 : index - 1 + buttons.length) % buttons.length];
          break;
        case "Home":
          target = buttons[0];
          break;
        case "End":
          target = buttons.at(-1);
          break;
        case "ArrowRight":
          if (buttons[index]?.getAttribute("aria-haspopup") !== "menu") return;
          buttons[index]?.click();
          break;
        case " ":
        case "Enter":
          // Keyboard activation must not depend on the opening pointer gesture's frame.
          canDismissFromPointer = true;
          buttons[index]?.click();
          break;
        case "ArrowLeft":
          if (level === 0) return;
        // Fall through to cancel this submenu only.
        case "Escape": {
          const parent = submenuTriggerStack[level];
          if (parent) {
            parent.focus({ preventScroll: true });
            closeMenusFromLevel(level);
          } else cleanup(null);
          break;
        }
        case "Tab":
          // Tab closes the menu and continues from the element that opened it.
          cleanup(null);
          return;
        default:
          return;
      }
      stopSafePolygonFromLevel(0);
      event.preventDefault();
      event.stopPropagation();
      if (target && target !== submenuTriggerStack[level + 1]) closeMenusFromLevel(level + 1);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest" });
    };

    const onFocusIn = (event: FocusEvent) => {
      if (!isNodeWithinMenuStack(event.target, menuStack)) cleanup(null, false);
    };
    const onWindowBlur = () => cleanup(null, false);

    const onPointerDown = (event: PointerEvent) => {
      if (!canDismissFromPointer || isNodeWithinMenuStack(event.target, menuStack)) {
        return;
      }
      cleanup(null);
    };

    const onContextMenu = (event: MouseEvent) => {
      if (!canDismissFromPointer || isNodeWithinMenuStack(event.target, menuStack)) {
        return;
      }
      event.preventDefault();
      cleanup(null);
    };

    const closeMenusFromLevel = (level: number) => {
      stopSafePolygonFromLevel(Math.max(0, level - 1));
      if (
        level > 0 &&
        menuStack.length > level &&
        isNodeWithinMenuStack(ownerDocument.activeElement, menuStack.slice(level))
      ) {
        menuStack[level - 1]?.focus({ preventScroll: true });
      }
      while (menuStack.length > level) {
        /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
        const trigger = submenuTriggerStack.pop();
        trigger?.setAttribute("aria-expanded", "false");
        if (trigger) delete trigger.dataset.popupOpen;
        menuStack.pop()?.remove();
        releaseIconsByLevel.pop()?.();
        /* fork:end fork-popup-surface */
      }
    };

    const openMenu = (
      entries: readonly ContextMenuItem<T>[],
      preferredLeft: number,
      preferredTop: number,
      level: number,
      parentTrigger?: HTMLButtonElement,
    ) => {
      closeMenusFromLevel(level);

      const menu = document.createElement("div");
      /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface
         The dropdown menu's own classes and slots, so every theme's menu rules reach this one. */
      const iconSlots: ContextMenuIconSlot[] = [];
      const appendIcon = (parent: HTMLElement, name: string, className: string) => {
        if (!hasContextMenuIcon(name)) return false;
        const host = document.createElement("span");
        host.className = "contents";
        parent.appendChild(host);
        iconSlots.push({ host, name, className });
        return true;
      };
      menu.className = cn(
        menuPopupClassName,
        "pointer-events-auto fixed z-[10000] min-w-40 max-w-[min(24rem,calc(100vw-0.5rem))] text-popover-foreground",
      );
      menu.dataset.slot = level === 0 ? "menu-popup" : "menu-sub-content";
      // Solid wherever it opens, like the Sidebar view menu (theme.custom.css).
      menu.dataset.forkSolidPopup = "";
      /* fork:end fork-popup-surface */
      if (level === 0 && minWidth !== undefined) {
        menu.style.minWidth = `min(${minWidth}px, calc(100vw - 0.5rem))`;
      }
      menu.style.left = `${preferredLeft}px`;
      menu.style.top = `${preferredTop}px`;
      menu.dataset.level = String(level);
      menu.dataset.contextMenu = "true";
      /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
      if (anchor) menu.dataset[level === 0 ? "forkAnchoredMenu" : "forkAnchoredSubmenu"] = "";
      /* fork:end fork-inlet-theme */
      menu.setAttribute("role", "menu");
      menu.setAttribute(
        "aria-label",
        parentTrigger?.textContent ??
          menuButton?.getAttribute("aria-label") ??
          m(msg("Context menu")),
      );
      menu.tabIndex = -1;

      const inner = document.createElement("div");
      /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
      inner.className =
        "max-h-[calc(100vh-0.5rem)] w-full min-w-0 overflow-y-auto overflow-x-hidden p-1";
      /* fork:end fork-popup-surface */

      for (const item of entries) {
        if (item.separatorBefore === true && inner.children.length > 0) {
          const separator = document.createElement("div");
          /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface
             Dividers run edge to edge across the list's 4px padding. */
          separator.className = "-mx-1 my-1 h-px bg-border forced-colors:bg-[GrayText]";
          separator.dataset.slot = "menu-separator";
          /* fork:end fork-popup-surface */
          separator.dataset.contextMenuSeparator = "true";
          separator.setAttribute("role", "separator");
          inner.appendChild(separator);
        }

        if (item.header === true) {
          const header = document.createElement("div");
          header.className = "px-2 py-1.5 font-medium text-muted-foreground text-xs";
          header.textContent = item.label;
          inner.appendChild(header);
          continue;
        }

        const hasChildren = Array.isArray(item.children) && item.children.length > 0;
        const isLeafDestructive =
          !hasChildren && (item.destructive === true || item.id === ("delete" as T));

        const button = document.createElement("button");
        button.type = "button";
        const isDisabled = item.disabled === true;
        button.disabled = isDisabled;
        button.tabIndex = -1;
        button.setAttribute("role", "menuitem");
        button.setAttribute("aria-disabled", String(isDisabled));
        /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
        button.className = cn(
          menuRowClassName,
          menuRowStateClassName,
          "w-full text-left data-popup-open:bg-accent data-popup-open:text-accent-foreground",
          // Only the active row lights: the pointer crosses others on its way into a submenu.
          "not-data-highlighted:not-data-popup-open:hover:bg-transparent!",
          "not-data-highlighted:data-[variant=destructive]:hover:text-destructive-foreground!",
          forcedColorsHighlightClassName,
        );
        button.dataset.slot = hasChildren
          ? "menu-sub-trigger"
          : typeof item.checked === "boolean"
            ? "menu-checkbox-item"
            : "menu-item";
        button.dataset.variant = isLeafDestructive ? "destructive" : "default";
        if (item.checked) button.dataset.checked = "";
        if (isDisabled) button.dataset.disabled = "";
        const iconClassName = `-mx-0.5 size-4.5 shrink-0 opacity-80 sm:size-4 ${
          isLeafDestructive ? "text-current" : "text-muted-foreground"
        }`;
        /* fork:end fork-popup-surface */

        if (typeof item.checked === "boolean") {
          button.setAttribute("role", "menuitemradio");
          button.setAttribute("aria-checked", item.checked ? "true" : "false");
          /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
          if (!item.checked || !appendIcon(button, "check", "size-4.5 shrink-0 sm:size-4")) {
            const spacer = document.createElement("span");
            spacer.className = "size-4.5 shrink-0 sm:size-4";
            spacer.setAttribute("aria-hidden", "true");
            button.appendChild(spacer);
          }
          /* fork:end fork-popup-surface */
        } else if (typeof item.iconImage === "string") {
          const image = document.createElement("img");
          image.src = item.iconImage;
          image.alt = "";
          /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
          image.className = "-mx-0.5 size-4.5 shrink-0 sm:size-4";
          button.appendChild(image);
        } else if (typeof item.icon === "string" && !appendIcon(button, item.icon, iconClassName)) {
          // An icon upstream added that the app's set does not map yet.
          /* fork:end fork-popup-surface */
          const icon = createIconElement(item.icon, isLeafDestructive ? "destructive" : "neutral");
          if (icon) {
            button.appendChild(icon);
          }
        }

        const label = document.createElement("span");
        label.className = "min-w-0 flex-1 truncate";
        label.textContent = item.label;
        button.appendChild(label);

        if (item.detail) {
          // The comma gives screen readers a pause between label and detail.
          button.setAttribute("aria-label", `${item.label}, ${item.detail}`);
          const detail = document.createElement("span");
          /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
          detail.className = "ms-auto shrink-0 ps-4 text-secondary-label tabular-nums";
          /* fork:end fork-popup-surface */
          detail.textContent = item.detail;
          button.appendChild(detail);
        }

        if (hasChildren) {
          button.setAttribute("aria-haspopup", "menu");
          button.setAttribute("aria-expanded", "false");
          /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
          appendIcon(
            button,
            "chevron-right",
            "-me-0.5 ms-auto size-4.5 shrink-0 text-muted-foreground opacity-80 sm:size-4",
          );
          /* fork:end fork-popup-surface */
        }

        if (!isDisabled) {
          let isHovered = false;
          let isFocused = false;
          const updateHighlight = () => {
            /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
            if (isHovered || isFocused) button.dataset.highlighted = "";
            else delete button.dataset.highlighted;
            /* fork:end fork-popup-surface */
          };
          const openSubmenu = (focusFirstItem = false) => {
            if (submenuTriggerStack[level + 1] !== button || !menuStack[level + 1]) {
              const rect = button.getBoundingClientRect();
              /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface
                 MenuSubPopup's offsets: against the row, its first row level with it. */
              const nextLeft = rect.right;
              const nextTop = rect.top - 5;
              openMenu(item.children!, nextLeft, nextTop, level + 1, button);
              button.dataset.popupOpen = "";
              /* fork:end fork-popup-surface */
              button.setAttribute("aria-expanded", "true");
            }

            const childMenu = menuStack[level + 1];
            if (!childMenu) {
              return;
            }
            if (focusFirstItem) {
              [...childMenu.querySelectorAll<HTMLButtonElement>("button")]
                .find((childButton) => !childButton.disabled)
                ?.focus();
            }
          };
          const activateHover = () => {
            button.focus({ preventScroll: true });
            isHovered = true;
            updateHighlight();
            if (hasChildren) {
              openSubmenu();
            } else {
              closeMenusFromLevel(level + 1);
            }
          };
          button.addEventListener("mouseenter", () => {
            const guard = safePolygonByLevel[level];
            if (guard) {
              if (guard.trigger === button) {
                stopSafePolygonFromLevel(level);
                button.focus({ preventScroll: true });
                isHovered = true;
                updateHighlight();
              } else {
                guard.pendingAction = activateHover;
              }
              return;
            }
            activateHover();
          });
          button.addEventListener("mouseleave", (event) => {
            isHovered = false;
            updateHighlight();
            const activeGuard = safePolygonByLevel[level];
            if (activeGuard) {
              if (activeGuard.pendingAction === activateHover) {
                activeGuard.pendingAction = isNodeWithinMenuStack(event.relatedTarget, [menu])
                  ? () => closeMenusFromLevel(level + 1)
                  : null;
              }
              return;
            }
            if (hasChildren && submenuTriggerStack[level + 1] === button) {
              const submenu = menuStack[level + 1];
              if (!submenu || isNodeWithinMenuStack(event.relatedTarget, [submenu])) {
                return;
              }
              const guard: SubmenuSafePolygon = {
                trigger: button,
                pendingAction: isNodeWithinMenuStack(event.relatedTarget, [menu])
                  ? () => closeMenusFromLevel(level + 1)
                  : null,
                stop: () => {},
              };
              safePolygonByLevel[level] = guard;
              const tracker = trackSafePolygon({
                reference: button,
                floating: submenu,
                side: resolveSubmenuSide(button, submenu),
                origin: { x: event.clientX, y: event.clientY },
                leaveEvent: {
                  type: event.type,
                  clientX: event.clientX,
                  clientY: event.clientY,
                  target: event.target,
                  relatedTarget: event.relatedTarget,
                },
                hasOpenChild: () => menuStack.length > level + 2,
                onLand() {
                  if (safePolygonByLevel[level] === guard) {
                    safePolygonByLevel[level] = undefined;
                  }
                },
                onClose() {
                  if (safePolygonByLevel[level] !== guard) return;
                  safePolygonByLevel[level] = undefined;
                  const nextAction = guard.pendingAction;
                  if (nextAction) {
                    nextAction();
                  } else {
                    closeMenusFromLevel(level + 1);
                  }
                },
              });
              if (tracker.active) {
                guard.stop = tracker.stop;
              } else if (safePolygonByLevel[level] === guard) {
                safePolygonByLevel[level] = undefined;
              }
            }
          });
          button.addEventListener("focus", () => {
            isFocused = true;
            updateHighlight();
          });
          button.addEventListener("blur", () => {
            isFocused = false;
            updateHighlight();
          });

          if (hasChildren) {
            button.addEventListener("click", (event) => {
              event.preventDefault();
              stopSafePolygonFromLevel(level);
              openSubmenu(true);
            });
          } else {
            button.addEventListener("click", () => {
              stopSafePolygonFromLevel(level);
              if (canDismissFromPointer) cleanup(item.id);
            });
          }
        }

        inner.appendChild(button);
      }

      menu.appendChild(inner);
      /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
      releaseIconsByLevel[level] = renderContextMenuIcons(iconSlots);
      /* fork:end fork-popup-surface */

      menu.addEventListener("mouseenter", () => {
        if (level > 0) {
          stopSafePolygonFromLevel(level - 1);
        }
        const guard = safePolygonByLevel[level];
        if (guard) {
          guard.pendingAction = () => closeMenusFromLevel(level + 1);
          return;
        }
        closeMenusFromLevel(level + 1);
      });
      // Like a native menu, take thumb Back/Forward presses instead of letting Chromium
      // run the app router's history underneath.
      const swallowThumbButton = (event: MouseEvent) => {
        if (event.button === 3 || event.button === 4) event.preventDefault();
      };
      menu.addEventListener("mousedown", swallowThumbButton);
      menu.addEventListener("mouseup", swallowThumbButton);

      ownerDocument.body.appendChild(menu);
      menuStack[level] = menu;
      submenuTriggerStack[level] = parentTrigger;

      requestAnimationFrame(() => {
        if (!parentTrigger) {
          clampMenuPosition(menu, preferredLeft, preferredTop, view);
          return;
        }
        // A fixed menu near the right edge shrinks to the space left; measure its real width.
        menu.style.width = "max-content";
        const { width } = menu.getBoundingClientRect();
        /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
        const roomLeft = parentTrigger.getBoundingClientRect().left;
        /* fork:end fork-popup-surface */
        const roomRight = view.innerWidth - preferredLeft;
        const flipLeft = width > roomRight && roomLeft > roomRight;
        clampMenuPosition(menu, flipLeft ? roomLeft - width : preferredLeft, preferredTop, view);
      });
    };

    ownerDocument.addEventListener("keydown", onKeyDown, true);
    ownerDocument.addEventListener("pointerdown", onPointerDown, true);
    ownerDocument.addEventListener("contextmenu", onContextMenu, true);
    /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme
       The position already hangs it below its button (custom/anchoredContextMenu.ts). The button
       is expanded first, so Inlet's morph finds it when the menu announces itself. */
    const anchorBox = anchor?.getBoundingClientRect();
    anchor?.setAttribute("aria-expanded", "true");
    /* fork:end fork-inlet-theme */
    openMenu(items, position?.x ?? 0, position?.y ?? 0, 0);
    menuButton?.setAttribute("aria-expanded", "true");
    /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
    const anchoredRoot = anchor ? menuStack[0] : undefined;
    if (anchor && anchorBox && anchoredRoot) {
      anchoredRoot.id = "fork-anchored-context-menu";
      anchoredRoot.dataset.forkTabMenu = "";
      anchoredRoot.dataset.side = "bottom";
      anchoredRoot.dataset.align = "start";
      anchoredRoot.style.setProperty("--anchor-width", `${anchorBox.width}px`);
      anchor.setAttribute("aria-controls", anchoredRoot.id);
    }
    /* fork:end fork-inlet-theme */
    activeContextMenuDismiss = dismiss;
    // A keyboard-opened menu starts on its first action, a pointer-opened one on the menu itself.
    // Without a source, guess from :focus-visible, which screen reader browse mode does not set.
    // Text fields always match :focus-visible, so they say nothing about how the menu opened.
    const openedFromKeyboard =
      source === "keyboard" ||
      (previouslyFocusedElement?.matches(":focus-visible") &&
        !previouslyFocusedElement.matches('input, textarea, select, [contenteditable="true"]'));
    const firstAction = openedFromKeyboard
      ? menuStack[0]?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      : null;
    (firstAction ?? menuStack[0])?.focus({ preventScroll: true });
    ownerDocument.addEventListener("focusin", onFocusIn);
    view.addEventListener("blur", onWindowBlur);

    requestAnimationFrame(() => {
      canDismissFromPointer = true;
    });
  });
}
