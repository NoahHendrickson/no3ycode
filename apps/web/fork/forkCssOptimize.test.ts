// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { transform, type Selector } from "lightningcss";
import { describe, expect, it } from "vite-plus/test";

import { partitionPaletteCss, type ForkPaletteBucket } from "./forkCssOptimize.ts";
import { SPLIT_STATIC_FILES } from "./vitePluginForkCssOptimize.ts";

const webSrcDir = NodePath.resolve(
  NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)),
  "../src",
);
const read = (file: string) => NodeFS.readFileSync(NodePath.join(webSrcDir, file), "utf8");

// Whole files the plugin moves into one palette's sheet (the virtual module's lists).
const PALETTE_FILES: Record<string, ForkPaletteBucket> = {
  "theme.custom.basic.css": "basic",
  "theme.custom.glass.css": "cool-darker",
  "theme.custom.glass-surfaces.css": "cool-darker",
  "theme.custom.glass-stage.css": "cool-darker",
  "theme.custom.inlet.css": "inlet",
  "theme.custom.inlet-composer.css": "inlet",
  "theme.custom.inlet-menus.css": "inlet",
  "theme.custom.inlet-peek.css": "inlet",
  "theme.custom.inlet-black.css": "inlet",
};
const POST_FILES = ["theme.custom.focus-rings.css", "theme.custom.interface-size.css"];

/** Each style rule's selectors, nesting resolved by lightningcss (lowered for a target without it). */
function styleSelectors(code: string): Selector[] {
  const selectors: Selector[] = [];
  const flat = transform({
    filename: "sheet.css",
    code: Buffer.from(code),
    errorRecovery: true,
    targets: { chrome: 111 << 16 },
  }).code;
  transform({
    filename: "sheet.css",
    code: flat,
    errorRecovery: true,
    visitor: { Rule: { style: (rule) => void selectors.push(...rule.value.selectors) } },
  });
  return selectors;
}

/** Every `data-fork-theme` value a selector names, at any depth (inside :is(), :not(), ...). */
function themesNamed(node: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const item of node) themesNamed(item, out);
  } else if (node !== null && typeof node === "object") {
    const record = node as Record<string, unknown>;
    const operation = record.operation as { value?: unknown } | undefined;
    if (
      record.type === "attribute" &&
      record.name === "data-fork-theme" &&
      typeof operation?.value === "string"
    ) {
      out.add(operation.value);
    }
    for (const value of Object.values(record)) themesNamed(value, out);
  }
  return out;
}

describe("forkCssOptimize", () => {
  it("lists every split file as one palette's sheet or a post sheet", () => {
    expect(new Set([...Object.keys(PALETTE_FILES), ...POST_FILES])).toEqual(SPLIT_STATIC_FILES);
  });

  // A file in one palette's sheet never loads under another palette, so a rule there that
  // another palette also needs silently stops applying to it.
  it("keeps every rule in a palette's whole-file sheet to that palette alone", () => {
    for (const [file, palette] of Object.entries(PALETTE_FILES)) {
      for (const selector of styleSelectors(read(file))) {
        const themes = [...themesNamed(selector)];
        expect({ file, themes }).toEqual({ file, themes: [palette] });
      }
    }
  });

  it("partitions theme.custom.palettes.css cleanly across palettes without dropping rules", () => {
    const parts = partitionPaletteCss(read("theme.custom.palettes.css"));
    expect(parts.shared).toContain('@import "./theme.custom.thread-composer.css";');
    expect(parts.shared).not.toContain("theme.custom.inlet");
    expect(parts.shared).not.toContain("theme.custom.basic");
    expect(parts.shared).not.toContain("theme.custom.glass");
    expect(parts.inlet).toContain('data-fork-theme="inlet"');
    expect(parts["cool-darker"]).toContain('data-fork-theme="cool-darker"');
    expect(parts.basic).toContain('data-fork-theme="basic"');
  });
});
