// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { partitionPaletteCss, unrollForkCssSelectors } from "./forkCssOptimize.ts";

const webSrcDir = NodePath.resolve(
  NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)),
  "../src",
);

describe("forkCssOptimize", () => {
  it("unrolls rightmost :is(...) into comma-separated selectors", () => {
    const css = `:root[data-fork="x"] :is([data-slot="menu-popup"], [data-slot="popover-popup"]) { color: red; }`;
    expect(unrollForkCssSelectors(css)).toBe(
      `:root[data-fork="x"] [data-slot="menu-popup"],\n:root[data-fork="x"] [data-slot="popover-popup"] { color: red; }`,
    );
  });

  it("unrolls rightmost :is(...) with trailing pseudo-elements", () => {
    const css = `:root[data-fork="x"] :is(button[data-fork-pill], [data-fork-pill] > button)::before { content: ""; }`;
    expect(unrollForkCssSelectors(css)).toBe(
      `:root[data-fork="x"] button[data-fork-pill]::before,\n:root[data-fork="x"] [data-fork-pill] > button::before { content: ""; }`,
    );
  });

  it("hoists :focus-visible and :focus out of :where(...) without producing empty :where()", () => {
    const css = `
:root[data-fork="x"] :where(:focus-visible) { outline-width: 1px; }
:root[data-fork="x"] :where([class*="focus-visible:ring-"]:focus-visible, [class*="has-focus:ring-inset"]:has(:focus)):where(:not([data-slot="scroll-area-viewport"])) { outline: 1px solid blue; }
`;
    const out = unrollForkCssSelectors(css);
    expect(out).not.toContain(":where()");
    expect(out).toContain(`:root[data-fork="x"] :where(:focus-visible)`);
    expect(out).toContain(
      `:root[data-fork="x"] :where([class*="focus-visible:ring-"]):focus-visible:where(:not([data-slot="scroll-area-viewport"]))`,
    );
    expect(out).toContain(
      `:root[data-fork="x"] :where([class*="has-focus:ring-inset"]:has(:focus)):where(:not([data-slot="scroll-area-viewport"]))`,
    );
  });

  it("partitions theme.custom.palettes.css cleanly across palettes without dropping rules", () => {
    const raw = NodeFS.readFileSync(NodePath.join(webSrcDir, "theme.custom.palettes.css"), "utf8");
    const parts = partitionPaletteCss(raw);
    expect(parts.shared).toContain('@import "./theme.custom.thread-composer.css";');
    expect(parts.shared).not.toContain("theme.custom.inlet");
    expect(parts.shared).not.toContain("theme.custom.basic");
    expect(parts.shared).not.toContain("theme.custom.glass");
    expect(parts.inlet).toContain('data-fork-theme="inlet"');
    expect(parts["cool-darker"]).toContain('data-fork-theme="cool-darker"');
    expect(parts.basic).toContain('data-fork-theme="basic"');
  });

  it("produces balanced CSS across every theme.custom*.css file", () => {
    const files = NodeFS.readdirSync(webSrcDir)
      .filter((f) => f.startsWith("theme.custom") && f.endsWith(".css"))
      .sort();
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const raw = NodeFS.readFileSync(NodePath.join(webSrcDir, file), "utf8");
      const out = unrollForkCssSelectors(raw);
      const uncommented = out.replace(/\/\*[\s\S]*?\*\//g, "");
      expect(uncommented).not.toContain(":where()");
      expect((out.match(/\{/g) ?? []).length).toBe((out.match(/\}/g) ?? []).length);
    }
  });
});
