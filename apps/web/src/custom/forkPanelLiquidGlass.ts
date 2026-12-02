/**
 * The sidebar's native glass behind a docked Threads panel on Flat Glass — see
 * `.fork/customizations.yaml#fork-cool-darker-sidebar-vibrancy`. The panel first turns clear once
 * main confirms the glass is behind it, so any refusal or other client keeps it opaque.
 */

import { observeResize } from "~/lib/observeResize";

import { stageChatColumn } from "./bots/stagePanels";
import { FORK_GLASS_3D_ATTRIBUTE } from "./forkGlass3d";
import {
  type PanelGlassFrame,
  readForkLiquidGlassBridge,
  syncNativeGlass,
} from "./forkNativeGlassSync";
import {
  FLAT_GLASS_BACKING_RGB,
  FORK_SIDEBAR_VIBRANCY_ATTRIBUTE,
  isForkSidebarLiquidGlassApplied,
} from "./forkSidebarVibrancy";

export const FORK_PANEL_LIQUID_GLASS_ATTRIBUTE = "data-fork-panel-liquid-glass";
/** On the stage row and inset the panel sits in: their opaque fills would hide the glass. */
export const FORK_PANEL_LIQUID_GLASS_BEHIND_ATTRIBUTE = "data-fork-panel-liquid-glass-behind";

type PanelGlassSetter = (frame: PanelGlassFrame | null, backing: number) => Promise<boolean>;

/** Flat Glass with the sidebar's Liquid Glass on: the only place a panel takes it. */
function wantsPanelGlass(root: Element): boolean {
  return (
    isForkSidebarLiquidGlassApplied(root) && root.getAttribute(FORK_GLASS_3D_ATTRIBUTE) === "off"
  );
}

function readPanelFrame(host: HTMLElement): PanelGlassFrame | null {
  const rect = host.getBoundingClientRect();
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  if (width <= 0 || height <= 0) return null;
  return { x: Math.round(rect.left), y: Math.round(rect.top), width, height };
}

// AppKit holds one panel glass per window: a second docked panel (a split's other pane) waits,
// opaque, and takes it when the first lets go.
let owner: (() => void) | null = null;
const waiting = new Set<() => void>();

function claimPanelGlass(start: () => () => void): () => void {
  let stop: (() => void) | null = null;
  const take = () => {
    waiting.delete(take);
    owner = take;
    stop = start();
  };
  if (owner === null) take();
  else waiting.add(take);
  return () => {
    waiting.delete(take);
    if (owner !== take) return;
    stop?.();
    owner = null;
    const [next] = waiting;
    next?.();
  };
}

/** Keeps the native glass on the docked `host` in its stage `row`. It moves only when the panel,
    the row or the conversation beside it resizes, the window resizes or zooms, or the glass mode
    changes, so nothing runs between changes. */
function followPanel(
  setPanelGlass: PanelGlassSetter,
  view: Window,
  host: HTMLElement,
  row: HTMLElement,
) {
  const root = host.ownerDocument.documentElement;
  const behind = [row, row.closest<HTMLElement>('[data-slot="sidebar-inset"]')].filter(
    (element): element is HTMLElement => element !== null,
  );
  let stamped = false;
  const stamp = (on: boolean) => {
    if (stamped === on) return;
    stamped = on;
    host.toggleAttribute(FORK_PANEL_LIQUID_GLASS_ATTRIBUTE, on);
    for (const element of behind) {
      element.toggleAttribute(FORK_PANEL_LIQUID_GLASS_BEHIND_ATTRIBUTE, on);
    }
  };

  const glass = syncNativeGlass({
    view,
    read: () => (wantsPanelGlass(root) ? readPanelFrame(host) : null),
    key: (frame) =>
      frame === null ? "null" : `${frame.x},${frame.y},${frame.width}x${frame.height}`,
    send: (frame) => {
      // Opaque before the glass goes, so the clear panel never shows the window's bare fill.
      if (frame === null) stamp(false);
      return setPanelGlass(frame, FLAT_GLASS_BACKING_RGB);
    },
    onAnswer: (frame, applied) => stamp(applied && frame !== null),
  });

  const chat = stageChatColumn(row);
  const stopResizes = [host, row, chat]
    .filter((element) => element !== null)
    .map((element) => observeResize(element, glass.schedule));
  const glassMode = new MutationObserver(glass.schedule);
  glassMode.observe(root, {
    attributes: true,
    attributeFilter: [FORK_SIDEBAR_VIBRANCY_ATTRIBUTE, FORK_GLASS_3D_ATTRIBUTE],
  });
  view.addEventListener("resize", glass.schedule);
  glass.schedule();

  return () => {
    glass.stop();
    for (const stop of stopResizes) stop();
    glassMode.disconnect();
    view.removeEventListener("resize", glass.schedule);
    stamp(false);
    void setPanelGlass(null, FLAT_GLASS_BACKING_RGB).catch(() => undefined);
  };
}

/** The native glass behind a docked Threads panel while the desktop has it; a no-op elsewhere. */
export function trackForkPanelLiquidGlass(host: HTMLElement, row: HTMLElement): () => void {
  const setPanelGlass = readForkLiquidGlassBridge().setPanelGlass;
  const view = host.ownerDocument.defaultView;
  if (setPanelGlass === null || view === null) return () => undefined;
  return claimPanelGlass(() => followPanel(setPanelGlass, view, host, row));
}
