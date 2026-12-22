// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/README.md` §4b and
 * `.fork/customizations.yaml#phosphor-duotone-icons`.
 *
 * The icon swap is invisible at every call site: upstream code still imports
 * from "lucide-react", and only the two alias entries redirect that to the
 * Hugeicons shim. That is exactly the §4 failure mode — drop either alias in a
 * sync and the app silently renders lucide again, with no conflict and no
 * error. These tests turn that into a red one. The id predates the move from
 * Phosphor to Hugeicons; the contract is the same.
 */

import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { createElement } from "react";
import * as Hg from "@hugeicons/core-free-icons";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { forkIconFills } from "~/custom/forkIconStyle";
import { FORK_PALETTES } from "~/custom/forkTheme";
import { canFill, type IconSvgElement } from "~/custom/icons/hugeiconsFill";
import { CircleCheckIcon, FolderIcon, XIcon, ZapIcon } from "~/custom/icons/lucide-hugeicons";

const webRoot = NodePath.resolve(NodeURL.fileURLToPath(new URL(".", import.meta.url)), "../..");
const repoRoot = NodePath.resolve(webRoot, "../..");
const SHIM_PATH = "src/custom/icons/lucide-hugeicons.tsx";

function read(relativePath: string): string {
  return NodeFS.readFileSync(NodePath.join(webRoot, relativePath), "utf8");
}

function sourceFiles(dir: string): string[] {
  if (!NodeFS.existsSync(dir)) return [];
  return NodeFS.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = NodePath.join(dir, entry.name);
    if (entry.name === "node_modules" || entry.name === "dist") return [];
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.isFile() && /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

/** Everything the Vite alias applies to. The alias rewrites the whole bundle
    graph, not just `apps/web/src`, so a `lucide-react` import that appears in a
    workspace package is aliased too — and would otherwise go unguarded. */
function aliasedSourceFiles(): string[] {
  return [
    ...sourceFiles(NodePath.join(webRoot, "src")),
    ...sourceFiles(NodePath.join(repoRoot, "packages")),
  ];
}

/** Named bindings pulled from "lucide-react" across the aliased graph. */
function importedLucideNames(): string[] {
  const names = new Set<string>();
  for (const file of aliasedSourceFiles()) {
    const source = NodeFS.readFileSync(file, "utf8");
    for (const match of source.matchAll(
      /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"lucide-react"/g,
    )) {
      for (const binding of (match[1] ?? "").split(",")) {
        const name = binding
          .trim()
          .replace(/^type\s+/, "")
          .split(/\s+as\s+/)[0]
          ?.trim();
        if (name) names.add(name);
      }
    }
  }
  return [...names];
}

describe("fork guard: phosphor-duotone-icons", () => {
  it("keeps the bundler alias pointing lucide-react at the shim", () => {
    const config = read("vite.config.ts");
    expect(config).toContain('"lucide-react": NodeURL.fileURLToPath(');
    expect(config).toContain(SHIM_PATH);
  });

  it("keeps the TypeScript path mapping in step with the bundler alias", () => {
    const tsconfig = read("tsconfig.json");
    expect(tsconfig).toContain(`"lucide-react": ["./${SHIM_PATH}"]`);
  });

  it("answers every popular project icon by name from the shim's table", async () => {
    // upstream's picker leads with these; a name the table cannot draw would
    // silently fall back to the folder glyph in the picker itself.
    const { lucideIconNames: iconNames } = await import("../overrides/lib/lucideIconByName");
    const options = read("src/projectIconOptions.ts");
    const popular = [...options.matchAll(/^\s+"([a-z0-9-]+)",$/gmu)].map((m) => m[1]);
    expect(popular.length).toBeGreaterThan(10);
    expect(popular.filter((name) => !iconNames.includes(name ?? ""))).toEqual([]);
  });

  it("keeps resolving project icons saved under an alias name", async () => {
    // The fork's picker has always offered every `*Icon` export, aliases
    // included, so these names can already be saved on a project.
    const { lucideIconByName, lucideIconNames } = await import("../overrides/lib/lucideIconByName");
    for (const name of [
      "more-horizontal",
      "x-circle",
      "package-plus",
      "circle-arrow-up",
      "square-arrow-out-up-right",
      "git-pull-request-arrow",
    ]) {
      expect(lucideIconNames).toContain(name);
      expect(lucideIconByName(name)).toBeDefined();
    }
    expect(lucideIconByName("structure-folder")).toBe(FolderIcon);
  });

  it("exports every lucide binding the app imports", () => {
    const shim = read(SHIM_PATH);
    const exported = new Set([
      ...[...shim.matchAll(/export const (\w+)/g)].map((m) => m[1]),
      ...[...shim.matchAll(/export function (\w+)/g)].map((m) => m[1]),
      ...[...shim.matchAll(/export type (\w+)/g)].map((m) => m[1]),
    ]);
    // A missing name means an upstream sync introduced a lucide icon the shim
    // has no mapping for. Fix: add a line to the table in the shim.
    expect(importedLucideNames().filter((name) => !exported.has(name))).toEqual([]);
  });

  it("renders Hugeicons rather than lucide, filling themed rows under the fork palettes", () => {
    const shim = read(SHIM_PATH);
    expect(shim).toContain('from "@hugeicons/core-free-icons"');
    expect(shim).toContain('"themed"');
    const lowDensity = /@media \(max-resolution: 1\.49dppx\) \{([\s\S]*?)\n\}/u.exec(
      read("src/theme.custom.css"),
    );
    expect(lowDensity?.[1]).toMatch(/svg\.lucide \[opacity="0\.2"\] \{\s*display: none;/u);
    // The shim must not re-import the package it stands in for — that would
    // alias lucide-react to itself and recurse.
    expect(shim).not.toMatch(/^\s*(?:import|export)\b[^\n]*from "lucide-react"/m);
  });

  it("keeps PR, review-thread, and alias glyphs semantically distinct", () => {
    const shim = read(SHIM_PATH);
    const maps = (exportName: string, lucideName: string, glyph: string) =>
      expect(shim).toMatch(
        new RegExp(`${exportName} = icon\\(\\s*"${lucideName}",\\s*Hg\\.${glyph},`, "u"),
      );
    maps("CircleDotIcon", "circle-dot", "CircleDotIcon");
    maps("GitPullRequestClosedIcon", "git-pull-request-closed", "GitPullRequestClosedIcon");
    maps("GitPullRequestDraftIcon", "git-pull-request-draft", "GitPullRequestDraftIcon");
    maps("ArrowUpRightIcon", "arrow-up-right", "ArrowUpRightIcon");
    expect(shim).toContain("MoreHorizontalIcon = EllipsisIcon");
    expect(shim).toContain("XCircleIcon = CircleXIcon");
  });

  it("fills every themed and styled row the table names, and only those", () => {
    // The table is the source of truth for which glyphs fill: a row the derivation cannot fill
    // must say "stroke", or it would quietly draw stroked under the fork palettes.
    const rows = [
      ...read(SHIM_PATH).matchAll(/icon\(\s*"([^"]+)",\s*Hg\.(\w+),\s*"(stroke|themed|styled)"/gu),
    ];
    expect(rows.length).toBeGreaterThan(250);
    const glyphs = Hg as unknown as Record<string, IconSvgElement>;
    const unfillable = rows
      .filter(([, , glyph, policy]) => policy !== "stroke" && !canFill(glyphs[glyph!]!))
      .map(([, name]) => name);
    expect(unfillable).toEqual([]);
  });

  it("fills under every fork palette and keeps the stroke under upstream themes until a style is picked", () => {
    for (const palette of FORK_PALETTES) expect(forkIconFills(null, "themed", palette)).toBe(true);
    expect(forkIconFills(null, "themed", null)).toBe(false);
    expect(forkIconFills(null, "styled", null)).toBe(true);
    for (const palette of [...FORK_PALETTES, null]) {
      for (const policy of ["themed", "styled"] as const) {
        expect(forkIconFills("filled", policy, palette)).toBe(true);
        expect(forkIconFills("outline", policy, palette)).toBe(false);
      }
    }
    expect(read(SHIM_PATH)).toContain("useForkIconFills(policy)");
  });

  it("offers the icon style under Appearance and resets it with Restore defaults", () => {
    const appearance = read("src/components/settings/AppearanceSettingsPanel.tsx");
    const panels = read("src/components/settings/SettingsPanels.tsx");
    expect(appearance).toContain('title="Icon style"');
    expect(panels).toContain('["Icon style"]');
    expect(panels).toContain("setIconStyle(null)");
  });

  it("drops every fill that is only style, and keeps the ones that mark a state", () => {
    for (const icon of ["WorktreeIcon", "ShieldOffFilledIcon"]) {
      expect(read(`src/custom/icons/${icon}.tsx`)).toContain('useForkIconFills("styled")');
    }
    expect(read("src/components/chat/ComposerFooterControls.tsx")).toContain(
      "FullAccessShieldIcon",
    );
    expect(read(SHIM_PATH)).toMatch(/DictationMicGlyph = icon\([^)]*"styled"\)/u);
    expect(read("src/custom/ThreadRowActionCell.tsx")).toContain('<PinIcon weight="fill"');
  });

  it("stamps lucide's class names so upstream icon assertions still pass", () => {
    const shim = read(SHIM_PATH);
    // Upstream identifies icons in tests by these classes (e.g. `lucide-x` in
    // MessagesTimeline.test.tsx). Drop them and those tests fail with a diff
    // that points at upstream code rather than at this shim.
    expect(shim).toContain("`lucide lucide-${lucideName}`");
    // Every entry in the table has to carry a name, or its icon renders
    // unclassed while the rest stay covered.
    expect([...shim.matchAll(/export const \w+ = icon\((.)/g)].filter((m) => m[1] !== '"')).toEqual(
      [],
    );
  });

  it("keeps lucide-react installed only as the alias target's public name", () => {
    const pkg = JSON.parse(read("package.json")) as {
      dependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.["@hugeicons/core-free-icons"]).toBeTruthy();
    expect(pkg.dependencies?.["@phosphor-icons/react"]).toBeUndefined();
    // lucide-react stays a dependency on purpose: it is the name every upstream
    // import site resolves through, and dropping it would break `tsc` for any
    // tool that does not read the fork's path mapping. Nothing renders from it.
    expect(pkg.dependencies?.["lucide-react"]).toBeTruthy();
  });

  it("catches import forms the named-binding scan would miss", () => {
    // The whole point of this guard is catching upstream drift, and a sync can
    // introduce `import Lucide from`, `import * as Lucide from`, or a dynamic
    // `import("lucide-react")` — none of which the `{ … }` scan above sees, so
    // a missing shim export would slip through to runtime.
    const offenders: string[] = [];
    // This file names all three forms in prose, and the shim is the alias
    // target rather than a consumer of it.
    const selfPath = NodeURL.fileURLToPath(import.meta.url);
    const srcRoot = NodePath.join(webRoot, "src");
    for (const file of aliasedSourceFiles()) {
      if (file === selfPath) continue;
      if (file.endsWith(SHIM_PATH.replaceAll("/", NodePath.sep))) continue;
      // An upstream module the fork shadows never reaches the bundle; its
      // override is scanned in its place.
      const relative = NodePath.relative(srcRoot, file);
      if (NodeFS.existsSync(NodePath.join(srcRoot, "overrides", relative))) continue;
      const source = NodeFS.readFileSync(file, "utf8");
      const hasDefaultOrNamespace =
        /import\s+(?:\*\s+as\s+\w+|\w+)\s*(?:,\s*\{[^}]*\})?\s*from\s*"lucide-react"/.test(source);
      const hasDynamic = /import\(\s*"lucide-react"\s*\)/.test(source);
      const hasRequire = /require\(\s*"lucide-react"\s*\)/.test(source);
      if (hasDefaultOrNamespace || hasDynamic || hasRequire) {
        offenders.push(NodePath.relative(repoRoot, file));
      }
    }
    // Fix: convert the import to named bindings, which the shim exports, or add
    // the missing shape to the shim.
    expect(offenders).toEqual([]);
  });

  it("actually renders lucide's class contract, not just declares it", () => {
    // Every other assertion here string-matches the shim's source, so a shim
    // that compiles but renders wrong would pass them all. Render one icon for
    // real and read the class off the SVG.
    const html = renderToStaticMarkup(createElement(XIcon));
    expect(html).toContain("<svg");
    expect(html).toContain("lucide lucide-x");
    // A filled weight draws the derived body through a mask; a stroke glyph has none.
    expect(renderToStaticMarkup(createElement(CircleCheckIcon, { weight: "fill" }))).toContain(
      "mask=",
    );
    expect(
      renderToStaticMarkup(createElement(CircleCheckIcon, { weight: "stroke" })),
    ).not.toContain("mask=");
    // A fill with nothing to cut out skips the mask (an offscreen pass on every paint).
    expect(renderToStaticMarkup(createElement(FolderIcon, { weight: "fill" }))).not.toContain(
      "mask=",
    );
    // The stroke lives on the <svg>, so a caller's stroke props reach the glyph (EffortGlyph's halo).
    const halo = renderToStaticMarkup(createElement(ZapIcon, { strokeWidth: 4 }));
    expect(halo).toContain('stroke-width="4"');
    expect(halo.match(/stroke-width=/gu)).toHaveLength(1);
    // A caller's own className must not displace the contract classes.
    expect(renderToStaticMarkup(createElement(XIcon, { className: "size-4" }))).toContain(
      "lucide lucide-x size-4",
    );
  });

  it("draws the checkbox and menu ticks with Hugeicons' own glyphs", () => {
    // These primitives inline their marks instead of importing lucide, so the alias never
    // reaches them; the fenced paths are Hugeicons' check and minus, verbatim.
    const pathOf = (glyph: ReadonlyArray<readonly [string, { readonly [key: string]: unknown }]>) =>
      String(glyph[0]?.[1]["d"]);
    const checkbox = read("src/components/ui/checkbox.tsx");
    const menu = read("src/components/ui/menu.tsx");
    expect(checkbox).toContain(`<path d="${pathOf(Hg.CheckIcon)}" />`);
    expect(checkbox).toContain(`<path d="${pathOf(Hg.MinusIcon)}" />`);
    expect(menu).toContain(`<path d="${pathOf(Hg.CheckIcon)}" />`);
  });
});
