/**
 * Fork guard — see `.fork/README.md` §4b and
 * `.fork/customizations.yaml#fork-glass-preview-parking`.
 */

import { describe, expect, it } from "vite-plus/test";

import { resolveHostedBrowserWebviewWrapperStyle } from "../browser/hostedBrowserWebviewStyle";

describe("fork-glass-preview-parking", () => {
  it("parks a background guest in the viewport, drawn but too faint to change a pixel", () => {
    const style = resolveHostedBrowserWebviewWrapperStyle({
      active: false,
      renderingActive: true,
      rect: { x: 12, y: 34, width: 800, height: 600 },
      hiddenSize: { width: 1280, height: 800 },
    });
    expect(style).toMatchObject({ left: 0, top: 0, zIndex: -1, visibility: "visible" });
    // The floor is the lowest value measured to keep captures fast; the ceiling is where white starts to paint.
    expect(style.opacity).toBeGreaterThanOrEqual(0.001);
    expect((style.opacity ?? 1) * 255).toBeLessThan(0.5);
  });
});
