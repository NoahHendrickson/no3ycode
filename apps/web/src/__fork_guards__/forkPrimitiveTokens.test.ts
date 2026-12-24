// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/README.md` §4b and
 * `.fork/customizations.yaml#fork-design-primitives`.
 *
 * Theme CSS sets the popups', rows', and tooltips' geometry through tokens these
 * primitives read (DESIGN-RULES C1). A sync that resolves one to upstream's side puts the literal
 * class back, and every theme's token for it silently stops applying.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const read = (name: string) =>
  NodeFS.readFileSync(
    NodeURL.fileURLToPath(new URL(`../components/ui/${name}`, import.meta.url)),
    "utf8",
  );

const POPUP = "rounded-(--fork-menu-radius,var(--radius-lg))";
const ROW = "rounded-(--fork-menu-row-radius,var(--radius-sm))";
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe("fork guard: fork-design-primitives", () => {
  it("rounds popups and their rows from the menu tokens", () => {
    // The menu's popup and row strings are shared with the in-page context menu.
    const menu = read("menu.tsx") + read("../../custom/menuClassNames.ts");
    expect(count(menu, POPUP)).toBe(1);
    expect(count(menu, ROW)).toBe(4);
    expect(count(read("select.tsx"), POPUP)).toBe(2);
    expect(count(read("select.tsx"), ROW)).toBe(1);
    expect(count(read("combobox.tsx"), POPUP)).toBe(1);
    expect(count(read("combobox.tsx"), ROW)).toBe(1);
    expect(count(read("autocomplete.tsx"), POPUP)).toBe(1);
    expect(count(read("autocomplete.tsx"), ROW)).toBe(1);
    expect(count(read("popover.tsx"), POPUP)).toBe(1);
    expect(count(read("preview-card.tsx"), POPUP)).toBe(1);
  });

  it("sizes tooltips from their tokens", () => {
    const tooltip = read("tooltip.tsx");
    expect(tooltip).toContain("rounded-(--fork-tooltip-radius,var(--radius-md))");
    expect(tooltip).toContain("text-(length:--fork-tooltip-font-size,var(--text-xs))");
    expect(tooltip).toContain("leading-(--fork-tooltip-line-height,var(--leading-snug))");
    expect(tooltip).toContain(
      "px-(--fork-tooltip-padding-inline,calc(var(--spacing)*2)) py-(--fork-tooltip-padding-block,var(--spacing))",
    );
  });
});
