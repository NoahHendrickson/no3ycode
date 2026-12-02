// @effect-diagnostics nodeBuiltinImport:off
/**
 * Fork sidebar Liquid Glass — see `.fork/customizations.yaml#fork-cool-darker-sidebar-vibrancy`.
 * Mounts AppKit's sidebar glass (`native/sidebar-glass/sidebar_glass.m`) under the docked sidebar
 * and behind Flat Glass new-agent draft cards. A docked stage panel (the sprint and
 * coordinator Threads panel) takes a second sidebar glass at its own frame on macOS 27+.
 */
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";

import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as Electron from "electron";

import * as DesktopIpc from "../ipc/DesktopIpc.ts";
import { isForkAuxiliaryWindow } from "./ForkAuxiliaryWindows.ts";
import { forkSenderWindow, isForkGlassActive } from "./ForkGlassState.ts";

const FORK_SET_SIDEBAR_LIQUID_GLASS_FRAME_CHANNEL = "fork:set-sidebar-liquid-glass-frame";
const FORK_SET_DRAFT_LIQUID_GLASS_CHANNEL = "fork:set-draft-liquid-glass";
const FORK_SET_PANEL_LIQUID_GLASS_CHANNEL = "fork:set-panel-liquid-glass";

/** Window backing colour behind AppKit's floating sidebar capsule (`#141618` for Full Glass). */
export const FORK_LIQUID_GLASS_BACKING_RGB = 0x141618;

/** CSS px: the docked sidebar's column runs the window's full height; a `height` makes it a band
    that tall along the window's top (Flat Glass's tab row). */
const ForkSidebarLiquidGlassFrame = Schema.Struct({
  width: Schema.Number,
  height: Schema.optional(Schema.Number),
});

export type ForkSidebarLiquidGlassFrame = typeof ForkSidebarLiquidGlassFrame.Type;

const ForkSidebarLiquidGlassFrameRequest = Schema.Struct({
  frame: Schema.NullOr(ForkSidebarLiquidGlassFrame),
  backing: Schema.Number,
});

const ForkRect2D = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
});

const ForkDraftLiquidGlassCard = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
  cornerRadius: Schema.Number,
});

/** Seconds and cubic-bezier control points of a CSS move AppKit replays on the cards. */
const ForkDraftLiquidGlassAnimation = Schema.Struct({
  duration: Schema.Number,
  x1: Schema.Number,
  y1: Schema.Number,
  x2: Schema.Number,
  y2: Schema.Number,
});

const ForkDraftLiquidGlassState = Schema.Struct({
  stage: ForkRect2D,
  imageKey: Schema.String,
  imageBase64: Schema.optional(Schema.String),
  image: ForkRect2D,
  cards: Schema.Array(ForkDraftLiquidGlassCard),
  animation: Schema.optional(ForkDraftLiquidGlassAnimation),
});

export type ForkDraftLiquidGlassState = typeof ForkDraftLiquidGlassState.Type;

/** CSS px from the window content's top left; null removes the panel's glass. */
const ForkPanelLiquidGlassRequest = Schema.Struct({
  frame: Schema.NullOr(ForkRect2D),
  backing: Schema.Number,
});

export type ForkPanelLiquidGlassFrame = typeof ForkRect2D.Type;

export type PanelGlassShowOptions = ForkPanelLiquidGlassFrame & { readonly backing: number };

const ForkDraftLiquidGlassRequest = Schema.Struct({
  state: Schema.NullOr(ForkDraftLiquidGlassState),
});

export type SidebarGlassShowOptions = {
  readonly width: number;
  readonly backing: number;
  /** Pins the glass to a band this tall at the window's top; absent runs it full height. */
  readonly height?: number;
};

export type SidebarGlassNativeAddon = {
  readonly isSupported: () => boolean;
  readonly show: (handle: Buffer, options: SidebarGlassShowOptions) => boolean;
  readonly hide: (handle: Buffer) => boolean;
  readonly setDraftGlass: (handle: Buffer, options: ForkDraftLiquidGlassState) => boolean;
  readonly hideDraftGlass: (handle: Buffer) => boolean;
  /** Absent from an addon built before panel glass; the panel then stays opaque. */
  readonly showPanelGlass?: (handle: Buffer, options: PanelGlassShowOptions) => boolean;
  readonly hidePanelGlass?: (handle: Buffer) => boolean;
};

let cachedAddon: SidebarGlassNativeAddon | null | undefined;
let loadFailure: { readonly path: string; readonly message: string } | null = null;

function resolveAddonCandidates(): readonly string[] {
  const candidates: string[] = [];
  // oxlint-disable-next-line t3code/no-global-process-runtime -- Native addon lookup targets the host Electron architecture.
  const arch = process.arch;
  const resourcesPath = (process as { resourcesPath?: unknown }).resourcesPath;
  if (Electron.app?.isPackaged && typeof resourcesPath === "string") {
    candidates.push(NodePath.join(resourcesPath, "sidebar-glass", "sidebar_glass.node"));
  }
  const appPath = Electron.app?.getAppPath?.();
  if (typeof appPath === "string" && appPath.length > 0) {
    candidates.push(
      NodePath.resolve(appPath, "../../native/sidebar-glass/build", arch, "sidebar_glass.node"),
      NodePath.resolve(appPath, "../native/sidebar-glass/build", arch, "sidebar_glass.node"),
    );
  }
  candidates.push(
    NodePath.resolve(process.cwd(), "native/sidebar-glass/build", arch, "sidebar_glass.node"),
    NodePath.resolve(process.cwd(), "../../native/sidebar-glass/build", arch, "sidebar_glass.node"),
  );
  return candidates;
}

function loadNativeAddon(): SidebarGlassNativeAddon | null {
  if (cachedAddon !== undefined) return cachedAddon;
  const req = NodeModule.createRequire(import.meta.url);
  for (const candidate of resolveAddonCandidates()) {
    if (!NodeFS.existsSync(candidate)) continue;
    try {
      const loaded = req(candidate) as Partial<SidebarGlassNativeAddon>;
      if (
        typeof loaded.isSupported === "function" &&
        typeof loaded.show === "function" &&
        typeof loaded.hide === "function" &&
        typeof loaded.setDraftGlass === "function" &&
        typeof loaded.hideDraftGlass === "function"
      ) {
        cachedAddon = loaded as SidebarGlassNativeAddon;
        return cachedAddon;
      }
      loadFailure = { path: candidate, message: "missing exports" };
    } catch (error) {
      // A wrong-arch build or a rejected signature lands here; keep trying the other paths.
      loadFailure = { path: candidate, message: String(error) };
    }
  }
  cachedAddon = null;
  return null;
}

/** The last addon load failure, once, so the caller can log why Liquid Glass fell back. */
export function takeForkLiquidGlassLoadFailure(): typeof loadFailure {
  const failure = loadFailure;
  loadFailure = null;
  return failure;
}

/** Test hook to inject a fake native addon without touching the filesystem. */
export function setSidebarGlassAddonForTests(
  addon: SidebarGlassNativeAddon | null | undefined,
): void {
  cachedAddon = addon;
}

/** A CSS length in macOS points at the page zoom, clamped to `limit` points; null when none is left. */
export function toClampedPoints(css: number, zoomFactor: number, limit: number): number | null {
  if (!Number.isFinite(css) || css <= 0 || limit <= 0) return null;
  const zoom = Number.isFinite(zoomFactor) && zoomFactor > 0 ? zoomFactor : 1;
  const points = Math.min(limit, Math.round(css * zoom));
  return points > 0 ? points : null;
}

/** True when macOS 26+ Liquid Glass is loadable and currently available. */
export function isForkLiquidGlassSupported(platform: NodeJS.Platform): boolean {
  if (platform !== "darwin") return false;
  const addon = loadNativeAddon();
  if (addon === null) return false;
  try {
    return addon.isSupported();
  } catch {
    return false;
  }
}

/** Removes only the sidebar Liquid Glass view on `window`, preserving any draft glass layer. */
function hideForkSidebarLiquidGlass(window: Electron.BrowserWindow): void {
  if (window.isDestroyed()) return;
  const addon = loadNativeAddon();
  if (addon === null) return;
  try {
    addon.hide(window.getNativeWindowHandle());
  } catch {
    // Best-effort removal on teardown.
  }
}

/** Removes any attached Liquid Glass view (sidebar, draft and panel) on `window`. */
export function clearForkLiquidGlass(window: Electron.BrowserWindow): void {
  if (window.isDestroyed()) return;
  const addon = loadNativeAddon();
  if (addon === null) return;
  try {
    const handle = window.getNativeWindowHandle();
    addon.hideDraftGlass(handle);
    addon.hidePanelGlass?.(handle);
    addon.hide(handle);
  } catch {
    // Best-effort removal on teardown.
  }
}

function scaleRect(
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  zoom: number,
) {
  return {
    x: rect.x * zoom,
    y: rect.y * zoom,
    width: rect.width * zoom,
    height: rect.height * zoom,
  };
}

function applyForkDraftLiquidGlass(
  window: Electron.BrowserWindow,
  state: ForkDraftLiquidGlassState | null,
): boolean {
  if (window.isDestroyed()) return false;
  const addon = loadNativeAddon();
  if (addon === null) return false;
  const handle = window.getNativeWindowHandle();
  if (state === null) {
    try {
      addon.hideDraftGlass(handle);
    } catch {
      // Best-effort teardown.
    }
    return true;
  }

  const rawZoom = window.webContents.getZoomFactor();
  const zoom = Number.isFinite(rawZoom) && rawZoom > 0 ? rawZoom : 1;
  const scaled: ForkDraftLiquidGlassState = {
    stage: scaleRect(state.stage, zoom),
    imageKey: state.imageKey,
    ...(state.imageBase64 !== undefined ? { imageBase64: state.imageBase64 } : {}),
    image: scaleRect(state.image, zoom),
    cards: state.cards.map((card) => ({
      ...scaleRect(card, zoom),
      cornerRadius: card.cornerRadius * zoom,
    })),
    ...(state.animation !== undefined ? { animation: state.animation } : {}),
  };

  try {
    return addon.setDraftGlass(handle, scaled);
  } catch {
    return false;
  }
}

/** Attaches, updates, or removes the sidebar Liquid Glass view on `window`. */
export function applyForkSidebarLiquidGlassFrame(
  window: Electron.BrowserWindow,
  frame: ForkSidebarLiquidGlassFrame | null,
  backingRgb: number = FORK_LIQUID_GLASS_BACKING_RGB,
): boolean {
  if (window.isDestroyed()) return false;

  const zoom = window.webContents.getZoomFactor();
  const [contentWidth = 0, contentHeight = 0] = window.getContentSize();
  const width =
    frame === null || contentHeight <= 0 ? null : toClampedPoints(frame.width, zoom, contentWidth);
  const height =
    frame?.height === undefined ? undefined : toClampedPoints(frame.height, zoom, contentHeight);
  if (width === null || height === null) {
    hideForkSidebarLiquidGlass(window);
    return true;
  }

  const addon = loadNativeAddon();
  if (addon === null) return false;

  const backing =
    Number.isFinite(backingRgb) && backingRgb >= 0 && backingRgb <= 0xffffff
      ? Math.trunc(backingRgb)
      : FORK_LIQUID_GLASS_BACKING_RGB;

  try {
    return addon.show(
      window.getNativeWindowHandle(),
      height === undefined ? { width, backing } : { width, backing, height },
    );
  } catch {
    return false;
  }
}

/** Attaches, moves, or removes a docked stage panel's glass on `window`. False when the panel
    should stay opaque: no addon, one built without panel glass, or the addon refused. */
export function applyForkPanelLiquidGlass(
  window: Electron.BrowserWindow,
  frame: ForkPanelLiquidGlassFrame | null,
  backingRgb: number,
): boolean {
  if (window.isDestroyed()) return false;
  const addon = loadNativeAddon();
  if (addon?.showPanelGlass === undefined || addon.hidePanelGlass === undefined) return false;
  const handle = window.getNativeWindowHandle();

  const rawZoom = window.webContents.getZoomFactor();
  const zoom = Number.isFinite(rawZoom) && rawZoom > 0 ? rawZoom : 1;
  const [contentWidth = 0, contentHeight = 0] = window.getContentSize();
  const rect = frame === null ? null : scaleRect(frame, zoom);
  const x = rect === null ? 0 : Math.max(0, Math.round(rect.x));
  const y = rect === null ? 0 : Math.max(0, Math.round(rect.y));
  const width = rect === null ? 0 : Math.min(contentWidth - x, Math.round(rect.width));
  const height = rect === null ? 0 : Math.min(contentHeight - y, Math.round(rect.height));
  try {
    if (width <= 0 || height <= 0) {
      addon.hidePanelGlass(handle);
      return true;
    }
    const backing =
      Number.isFinite(backingRgb) && backingRgb >= 0 && backingRgb <= 0xffffff
        ? Math.trunc(backingRgb)
        : FORK_LIQUID_GLASS_BACKING_RGB;
    return addon.showPanelGlass(handle, { x, y, width, height, backing });
  } catch {
    return false;
  }
}

const resolveLiquidGlassWindow = Effect.fn("desktop.ipc.fork.resolveLiquidGlassWindow")(function* (
  event: DesktopIpc.DesktopIpcInvokeEvent | undefined,
  enabling: boolean,
) {
  const platform = yield* HostProcess.Platform;
  if (platform !== "darwin") return null;
  const target = yield* forkSenderWindow(event);
  if (target === null || target.isDestroyed() || isForkAuxiliaryWindow(target)) {
    return null;
  }
  if (enabling && !isForkGlassActive(target)) {
    return null;
  }
  return target;
});

export const setForkSidebarLiquidGlassFrame = DesktopIpc.makeIpcMethod({
  channel: FORK_SET_SIDEBAR_LIQUID_GLASS_FRAME_CHANNEL,
  payload: ForkSidebarLiquidGlassFrameRequest,
  result: Schema.Boolean,
  handler: Effect.fn("desktop.ipc.fork.setSidebarLiquidGlassFrame")(function* (request, event) {
    const target = yield* resolveLiquidGlassWindow(event, request.frame !== null);
    if (target === null) return false;
    return applyForkSidebarLiquidGlassFrame(target, request.frame, request.backing);
  }),
});

export const setForkDraftLiquidGlass = DesktopIpc.makeIpcMethod({
  channel: FORK_SET_DRAFT_LIQUID_GLASS_CHANNEL,
  payload: ForkDraftLiquidGlassRequest,
  result: Schema.Boolean,
  handler: Effect.fn("desktop.ipc.fork.setDraftLiquidGlass")(function* (request, event) {
    const target = yield* resolveLiquidGlassWindow(event, request.state !== null);
    if (target === null) return false;
    return applyForkDraftLiquidGlass(target, request.state);
  }),
});

export const setForkPanelLiquidGlass = DesktopIpc.makeIpcMethod({
  channel: FORK_SET_PANEL_LIQUID_GLASS_CHANNEL,
  payload: ForkPanelLiquidGlassRequest,
  result: Schema.Boolean,
  handler: Effect.fn("desktop.ipc.fork.setPanelLiquidGlass")(function* (request, event) {
    const target = yield* resolveLiquidGlassWindow(event, request.frame !== null);
    if (target === null) return false;
    return applyForkPanelLiquidGlass(target, request.frame, request.backing);
  }),
});
