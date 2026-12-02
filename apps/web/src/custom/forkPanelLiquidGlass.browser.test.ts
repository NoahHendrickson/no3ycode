import { describe, expect, it, vi } from "vite-plus/test";

import {
  FORK_PANEL_LIQUID_GLASS_ATTRIBUTE,
  FORK_PANEL_LIQUID_GLASS_BEHIND_ATTRIBUTE,
  trackForkPanelLiquidGlass,
} from "./forkPanelLiquidGlass";

type Frame = { x: number; y: number; width: number; height: number } | null;

/** Flat Glass with the sidebar's native glass, a bridge answering `answer`, and a stage row of
    an inset holding a conversation, a docked Threads panel and the right panel after it. */
function stubDockedPanel(answer: (frame: Frame) => boolean) {
  const root = document.documentElement;
  root.setAttribute("data-fork-sidebar-vibrancy", "liquid-glass");
  root.setAttribute("data-fork-glass-3d", "off");
  const setPanelGlass = vi.fn((frame: Frame, _backing: number) => Promise.resolve(answer(frame)));
  const globals = globalThis as { forkDesktopBridge?: unknown };
  globals.forkDesktopBridge = { sidebarLiquidGlass: { setPanelGlass } };

  const inset = document.createElement("main");
  inset.dataset.slot = "sidebar-inset";
  inset.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:600px";
  const row = document.createElement("div");
  row.style.cssText = "display:flex;width:100%;height:100%";
  const chat = document.createElement("div");
  chat.style.cssText = "flex:1";
  const host = document.createElement("div");
  host.dataset.previewPanelMode = "inline";
  host.dataset.previewPanelMaximized = "false";
  host.style.cssText = "width:300px;flex-shrink:0";
  const rightPanel = document.createElement("div");
  rightPanel.dataset.previewPanelMode = "inline";
  rightPanel.style.cssText = "width:0;flex-shrink:0";
  row.append(chat, host, rightPanel);
  inset.append(row);
  document.body.append(inset);
  return {
    root,
    inset,
    row,
    host,
    rightPanel,
    setPanelGlass,
    sent: () => setPanelGlass.mock.calls.map(([frame]) => frame),
    [Symbol.dispose]() {
      inset.remove();
      root.removeAttribute("data-fork-sidebar-vibrancy");
      root.removeAttribute("data-fork-glass-3d");
      delete globals.forkDesktopBridge;
    },
  };
}

describe("trackForkPanelLiquidGlass", () => {
  it("clears the panel only once the glass is behind it, and follows it along the row", async () => {
    using stage = stubDockedPanel(() => true);
    const stop = trackForkPanelLiquidGlass(stage.host);

    await vi.waitFor(() =>
      expect(stage.host.hasAttribute(FORK_PANEL_LIQUID_GLASS_ATTRIBUTE)).toBe(true),
    );
    expect(stage.sent().at(-1)).toEqual({ x: 700, y: 0, width: 300, height: 600 });
    expect(stage.row.hasAttribute(FORK_PANEL_LIQUID_GLASS_BEHIND_ATTRIBUTE)).toBe(true);
    expect(stage.inset.hasAttribute(FORK_PANEL_LIQUID_GLASS_BEHIND_ATTRIBUTE)).toBe(true);

    // The right panel opening beside it moves the panel without resizing it.
    stage.rightPanel.style.width = "200px";
    await vi.waitFor(() =>
      expect(stage.sent().at(-1)).toEqual({ x: 500, y: 0, width: 300, height: 600 }),
    );

    // Leaving Flat Glass: opaque first, then the glass goes.
    stage.root.setAttribute("data-fork-glass-3d", "full");
    await vi.waitFor(() => expect(stage.sent().at(-1)).toBeNull());
    expect(stage.host.hasAttribute(FORK_PANEL_LIQUID_GLASS_ATTRIBUTE)).toBe(false);
    expect(stage.row.hasAttribute(FORK_PANEL_LIQUID_GLASS_BEHIND_ATTRIBUTE)).toBe(false);

    stop();
  });

  it("stays opaque when the desktop refuses, and hides the glass when it stops", async () => {
    using stage = stubDockedPanel((frame) => frame === null);
    const stop = trackForkPanelLiquidGlass(stage.host);
    await vi.waitFor(() => expect(stage.setPanelGlass).toHaveBeenCalled());
    // The tracker's answer handler was registered first, so it has run once this has.
    await stage.setPanelGlass.mock.results[0]?.value;
    expect(stage.host.hasAttribute(FORK_PANEL_LIQUID_GLASS_ATTRIBUTE)).toBe(false);
    expect(stage.inset.hasAttribute(FORK_PANEL_LIQUID_GLASS_BEHIND_ATTRIBUTE)).toBe(false);

    stop();
    expect(stage.sent().at(-1)).toBeNull();
  });

  it("leaves a panel opaque where the desktop has no panel glass", () => {
    using stage = stubDockedPanel(() => true);
    (globalThis as { forkDesktopBridge?: unknown }).forkDesktopBridge = {
      sidebarLiquidGlass: {},
    };
    const stop = trackForkPanelLiquidGlass(stage.host);
    expect(stage.host.hasAttribute(FORK_PANEL_LIQUID_GLASS_ATTRIBUTE)).toBe(false);
    stop();
  });
});
