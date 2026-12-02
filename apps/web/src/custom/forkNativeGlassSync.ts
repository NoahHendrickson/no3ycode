/**
 * The desktop's native glass layers (sidebar, Threads panel, new-agent draft) as the page sees
 * them — see `.fork/customizations.yaml#fork-cool-darker-sidebar-vibrancy`. Mirrors preload's
 * `forkDesktopBridge.sidebarLiquidGlass` and apps/desktop/src/fork/ForkLiquidGlass.ts.
 */

import type { DraftLiquidGlassPayload } from "./forkDraftLiquidGlass";

/** CSS px: the docked sidebar's column runs the window's full height; a `height` makes it a band
    that tall along the window's top. */
export type SidebarGlassFrame = { readonly width: number; readonly height?: number };

/** CSS px from the window's top left. */
export type PanelGlassFrame = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

type ForkLiquidGlassBridge = {
  readonly setFrame:
    | ((frame: SidebarGlassFrame | null, backing: number) => Promise<boolean>)
    | null;
  readonly setPanelGlass:
    | ((frame: PanelGlassFrame | null, backing: number) => Promise<boolean>)
    | null;
  readonly setDraftGlass: ((state: DraftLiquidGlassPayload | null) => Promise<boolean>) | null;
};

/** The bridge's glass methods this desktop has; a web client or an older desktop has none. */
export function readForkLiquidGlassBridge(): ForkLiquidGlassBridge {
  const bridge = (globalThis as { forkDesktopBridge?: { sidebarLiquidGlass?: unknown } })
    .forkDesktopBridge;
  const lg: unknown =
    typeof bridge === "object" && bridge !== null ? bridge.sidebarLiquidGlass : null;
  const methods = typeof lg === "object" && lg !== null ? (lg as Record<string, unknown>) : {};
  const method = <F>(name: string) =>
    typeof methods[name] === "function" ? (methods[name] as F) : null;
  return {
    setFrame: method("setFrame"),
    setPanelGlass: method("setPanelGlass"),
    setDraftGlass: method("setDraftGlass"),
  };
}

/**
 * Keeps one native glass layer on what `read` measures: at most one send a frame and one in
 * flight, nothing re-sent that main already holds, and a re-read after each answer in case the
 * page moved meanwhile. A refusal waits for the next change rather than asking every frame.
 */
export function syncNativeGlass<T>(options: {
  readonly view: Window;
  readonly read: () => T;
  readonly key: (value: T) => string;
  readonly send: (value: T) => Promise<boolean>;
  readonly onAnswer: (value: T, applied: boolean) => void;
  readonly isStale?: () => boolean;
}) {
  const { view, read, send, onAnswer } = options;
  // Main converts CSS px to points with the zoom factor, so a zoom re-sends an unchanged frame.
  const keyOf = (value: T) => `${options.key(value)}@${view.devicePixelRatio}`;
  let active = true;
  let inFlight = false;
  let lastKey: string | null = null;
  let request: number | null = null;
  const live = () => active && options.isStale?.() !== true;

  const push = () => {
    request = null;
    if (!live() || inFlight) return;
    const value = read();
    const key = keyOf(value);
    if (key === lastKey) return;
    inFlight = true;
    void send(value).then(
      (applied) => {
        inFlight = false;
        if (!live()) return;
        lastKey = applied ? key : null;
        onAnswer(value, applied);
        if (applied && keyOf(read()) !== key) schedule();
      },
      () => {
        inFlight = false;
        if (!live()) return;
        lastKey = null;
        onAnswer(value, false);
      },
    );
  };

  const schedule = () => {
    if (!live() || request !== null) return;
    if (typeof view.requestAnimationFrame !== "function") {
      push();
      return;
    }
    request = view.requestAnimationFrame(push);
  };

  const stop = () => {
    active = false;
    if (request !== null) view.cancelAnimationFrame(request);
    request = null;
  };

  return { push, schedule, stop };
}
