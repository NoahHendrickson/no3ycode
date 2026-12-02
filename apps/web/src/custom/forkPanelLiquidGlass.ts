/**
 * The sidebar's native glass behind a docked Threads panel on Flat Glass — see
 * `.fork/customizations.yaml#fork-cool-darker-sidebar-vibrancy`. The panel turns clear only once
 * main confirms the glass is behind it, so any refusal or other client keeps it opaque.
 */

import { observeResize } from "~/lib/observeResize";

import { FORK_GLASS_3D_ATTRIBUTE } from "./forkGlass3d";
import {
  FLAT_GLASS_BACKING_RGB,
  FORK_SIDEBAR_VIBRANCY_ATTRIBUTE,
  isForkSidebarLiquidGlassApplied,
} from "./forkSidebarVibrancy";

export const FORK_PANEL_LIQUID_GLASS_ATTRIBUTE = "data-fork-panel-liquid-glass";
/** On the stage row and inset the panel sits in: their opaque fills would hide the glass. */
export const FORK_PANEL_LIQUID_GLASS_BEHIND_ATTRIBUTE = "data-fork-panel-liquid-glass-behind";

/** CSS px from the window's top left. Mirrors apps/desktop/src/fork/ForkLiquidGlass.ts. */
type PanelGlassFrame = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

type PanelGlassSetter = (frame: PanelGlassFrame | null, backing: number) => Promise<boolean>;

function readPanelGlassSetter(): PanelGlassSetter | null {
  const bridge = (globalThis as { forkDesktopBridge?: unknown }).forkDesktopBridge;
  if (typeof bridge !== "object" || bridge === null) return null;
  const lg = (bridge as { sidebarLiquidGlass?: unknown }).sidebarLiquidGlass;
  if (typeof lg !== "object" || lg === null) return null;
  const setter = (lg as { setPanelGlass?: unknown }).setPanelGlass;
  return typeof setter === "function" ? (setter as PanelGlassSetter) : null;
}

/** Flat Glass with the sidebar's Liquid Glass on: the only place a panel takes it. */
function wantsPanelGlass(root: Element): boolean {
  return (
    isForkSidebarLiquidGlassApplied(root) && root.getAttribute(FORK_GLASS_3D_ATTRIBUTE) === "off"
  );
}

function readPanelFrame(host: HTMLElement): PanelGlassFrame | null {
  if (host.dataset.previewPanelMode !== "inline" || host.dataset.previewPanelMaximized === "true") {
    return null;
  }
  const rect = host.getBoundingClientRect();
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  if (width <= 0 || height <= 0) return null;
  return { x: Math.round(rect.left), y: Math.round(rect.top), width, height };
}

/** Main converts CSS px to points with the zoom factor, so a zoom change re-sends the frame. */
function frameKey(frame: PanelGlassFrame | null, ratio: number): string {
  return frame === null ? "null" : `${frame.x},${frame.y},${frame.width}x${frame.height}@${ratio}`;
}

// AppKit holds one panel glass per window; a second docked panel (a split's other pane) stays opaque.
let owner: object | null = null;

/**
 * Keeps the native glass on `host`'s frame while it is a docked panel. Every change that can move
 * it is a resize somewhere in its row (itself, the row, a sibling panel), a window resize or zoom,
 * or the glass mode changing, so nothing runs between changes.
 */
export function trackForkPanelLiquidGlass(host: HTMLElement): () => void {
  const setPanelGlass = readPanelGlassSetter();
  const row = host.parentElement;
  const view = host.ownerDocument.defaultView;
  if (setPanelGlass === null || row === null || view === null || owner !== null) {
    return () => undefined;
  }
  const token = {};
  owner = token;
  const root = host.ownerDocument.documentElement;
  const behind = [row, host.closest<HTMLElement>('[data-slot="sidebar-inset"]')].filter(
    (element): element is HTMLElement => element !== null,
  );

  let active = true;
  let inFlight = false;
  let stamped = false;
  let lastKey: string | null = null;
  let frameRequest: number | null = null;

  const stamp = (on: boolean) => {
    if (stamped === on) return;
    stamped = on;
    host.toggleAttribute(FORK_PANEL_LIQUID_GLASS_ATTRIBUTE, on);
    for (const element of behind) {
      element.toggleAttribute(FORK_PANEL_LIQUID_GLASS_BEHIND_ATTRIBUTE, on);
    }
  };

  const readFrame = () => (wantsPanelGlass(root) ? readPanelFrame(host) : null);

  const push = () => {
    frameRequest = null;
    if (!active || inFlight) return;
    const frame = readFrame();
    const key = frameKey(frame, view.devicePixelRatio);
    if (key === lastKey) return;
    // Opaque before the glass goes, so the clear panel never shows the window's bare fill.
    if (frame === null) stamp(false);
    inFlight = true;
    void setPanelGlass(frame, FLAT_GLASS_BACKING_RGB).then(
      (applied) => {
        inFlight = false;
        if (!active) return;
        if (frame !== null && !applied) {
          // Refused (Reduce Transparency, macOS 26, an older addon): the next change asks again,
          // rather than every frame.
          lastKey = null;
          stamp(false);
          return;
        }
        lastKey = key;
        if (frame !== null) stamp(true);
        if (frameKey(readFrame(), view.devicePixelRatio) !== lastKey) schedule();
      },
      () => {
        inFlight = false;
        lastKey = null;
        if (active) stamp(false);
      },
    );
  };

  const schedule = () => {
    if (!active || frameRequest !== null) return;
    frameRequest = view.requestAnimationFrame(push);
  };

  const stopResizes = new Map<Element, () => void>();
  const observeRow = () => {
    const watched = new Set<Element>([host, row, ...row.children]);
    for (const [element, stop] of stopResizes) {
      if (watched.has(element)) continue;
      stop();
      stopResizes.delete(element);
    }
    for (const element of watched) {
      if (!stopResizes.has(element)) stopResizes.set(element, observeResize(element, schedule));
    }
  };
  observeRow();
  const rowChildren = new MutationObserver(() => {
    observeRow();
    schedule();
  });
  rowChildren.observe(row, { childList: true });
  const glassMode = new MutationObserver(schedule);
  glassMode.observe(root, {
    attributes: true,
    attributeFilter: [FORK_SIDEBAR_VIBRANCY_ATTRIBUTE, FORK_GLASS_3D_ATTRIBUTE],
  });
  view.addEventListener("resize", schedule);
  schedule();

  return () => {
    active = false;
    if (frameRequest !== null) view.cancelAnimationFrame(frameRequest);
    for (const stop of stopResizes.values()) stop();
    rowChildren.disconnect();
    glassMode.disconnect();
    view.removeEventListener("resize", schedule);
    stamp(false);
    if (owner === token) owner = null;
    void setPanelGlass(null, FLAT_GLASS_BACKING_RGB).catch(() => undefined);
  };
}
