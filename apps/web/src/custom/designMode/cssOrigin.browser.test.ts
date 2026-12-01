import { expect, it } from "vite-plus/test";

import { resolveDeclarationOrigins } from "./cssOrigin";

/** A page with one rule in a <style> and one in an adopted sheet, both on `.chip`. */
function chipPage(styleRule: string, adoptedRule: string) {
  const style = document.createElement("style");
  style.textContent = styleRule;
  document.head.append(style);
  const adopted = new CSSStyleSheet();
  adopted.replaceSync(adoptedRule);
  document.adoptedStyleSheets = [adopted];
  const chip = document.createElement("div");
  chip.className = "chip";
  document.body.append(chip);
  return {
    chip,
    [Symbol.dispose]() {
      document.adoptedStyleSheets = [];
      style.remove();
      chip.remove();
    },
  };
}

// The fork's palette CSS is adopted (custom/forkPaletteSheets.ts), so a walk of
// document.styleSheets alone misses the rule that actually wins.
it("names a winning rule from an adopted stylesheet", () => {
  using page = chipPage(".chip { padding-left: 4px; }", ".chip { padding-left: 8px; }");
  const measured = getComputedStyle(page.chip).paddingLeft;

  const origin = resolveDeclarationOrigins(
    page.chip,
    ["padding-left"],
    new Map([["padding-left", measured]]),
    () => null,
  ).get("padding-left");

  expect(measured).toBe("8px");
  expect(origin?.culprit).toMatchObject({
    selectorText: ".chip",
    stylesheet: "<adopted stylesheet>",
  });
});
