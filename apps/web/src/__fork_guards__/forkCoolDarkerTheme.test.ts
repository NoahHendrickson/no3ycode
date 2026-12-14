// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/README.md` §4b and
 * `.fork/customizations.yaml#fork-cool-darker-theme`.
 *
 * Glass is the fork's cool, dark palette. Losing the preference wiring
 * leaves the Appearance option as a dead label; losing the CSS attribute
 * selectors silently paints it with default Dark fills.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import {
  COOL_DARKER_BACKGROUND,
  COOL_DARKER_LABEL,
  COOL_DARKER_THEME,
  FORK_PALETTE_LABELS,
  FORK_PALETTE_STORAGE_KEY,
  FORK_PALETTES,
  FORK_THEME_ATTRIBUTE,
  applyForkPaletteAttribute,
  resolveActiveForkPalette,
} from "../custom/forkTheme";
import { FORK_MARKER_ATTRIBUTE, FORK_MARKER_VALUE } from "../custom/forkMarker";
import { cssRules, declarationHex, ruleBodyFor } from "./cssRules";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const MARKER = `:root[${FORK_MARKER_ATTRIBUTE}="${FORK_MARKER_VALUE}"]`;
const theme = [
  readSibling("../theme.custom.css"),
  readSibling("../theme.custom.palettes.css"),
].join("\n");
const themeRules = cssRules(theme);
const indexHtml = readSibling("../../index.html");
// Upstream #25651 moved the Interface rows to AppearanceSettingsPanel; restore stays in SettingsPanels.
const settingsPanels =
  readSibling("../components/settings/SettingsPanels.tsx") +
  readSibling("../components/settings/AppearanceSettingsPanel.tsx") +
  readSibling("../custom/ForkThemePicker.tsx");
const forkTheme = readSibling("../custom/forkTheme.ts");
const customizations = readSibling("../../../../.fork/customizations.yaml");

const DARKER_STAGE = [`${MARKER}.dark[${FORK_THEME_ATTRIBUTE}="${COOL_DARKER_THEME}"]`];
const DARKER_PANEL = [
  `${MARKER}.dark[${FORK_THEME_ATTRIBUTE}="${COOL_DARKER_THEME}"]`,
  '[data-sidebar-version="v2"]',
];

describe("fork guard: fork-cool-darker-theme", () => {
  it("registers Glass on the shared fork palette key", () => {
    expect(customizations).toContain("id: fork-cool-darker-theme");
    expect(customizations).toContain("t3code:fork-theme");
    expect(forkTheme).toContain(`export const COOL_DARKER_THEME = "${COOL_DARKER_THEME}"`);
    expect(forkTheme).toContain(
      `export const COOL_DARKER_BACKGROUND = "${COOL_DARKER_BACKGROUND}"`,
    );
    expect(forkTheme).toContain(`FORK_PALETTE_STORAGE_KEY = "${FORK_PALETTE_STORAGE_KEY}"`);
    // FORK_PALETTES is the single source of truth — no hand-extended || chain.
    expect(forkTheme).toMatch(
      /function isForkPalette[\s\S]*?\(FORK_PALETTES as readonly string\[\]\)\.includes\(value\)/u,
    );
    expect(resolveActiveForkPalette({ theme: "dark", palette: "cool-darker" })).toBe("cool-darker");
    expect(resolveActiveForkPalette({ theme: "system", palette: "cool-darker" })).toBeNull();
  });

  it("offers Glass in Appearance via the fork palette adapter", () => {
    expect(FORK_PALETTES).toContain(COOL_DARKER_THEME);
    expect(FORK_PALETTE_LABELS[COOL_DARKER_THEME]).toBe(COOL_DARKER_LABEL);
    expect(settingsPanels).toContain("FORK_PALETTES.map");
  });

  it("stamps and clears the fork theme attribute from the palette", () => {
    const attrs = new Map<string, string>();
    const root = {
      setAttribute(name: string, value: string) {
        attrs.set(name, value);
      },
      removeAttribute(name: string) {
        attrs.delete(name);
      },
    };
    applyForkPaletteAttribute(root, "cool-darker");
    expect(attrs.get(FORK_THEME_ATTRIBUTE)).toBe(COOL_DARKER_THEME);
    applyForkPaletteAttribute(root, null);
    expect(attrs.has(FORK_THEME_ATTRIBUTE)).toBe(false);
  });

  it("paints every opaque surface from one neutral base", () => {
    const stage = ruleBodyFor(themeRules, DARKER_STAGE);
    const panel = ruleBodyFor(themeRules, DARKER_PANEL);
    expect(declarationHex(stage, "--fork-flat-glass-base")).toBe(COOL_DARKER_BACKGROUND);
    expect(stage).toContain("--background: var(--fork-flat-glass-base);");
    expect(stage).toContain("--fork-composer-control-ink: rgb(255 255 255 / 57%);");
    expect(panel).toContain("--sidebar: var(--fork-flat-glass-base);");
    // The rows are the base's lift steps, which are opaque: a wash over an opaque panel is not glass.
    expect(stage).toMatch(
      /--fork-flat-glass-lift-2:\s*color-mix\([^;]*var\(--fork-flat-glass-base\)\);/u,
    );
    expect(panel).toContain("--sidebar-row-hover: var(--fork-flat-glass-lift-1);");
    expect(panel).toContain("--sidebar-row-active: var(--fork-flat-glass-lift-2);");
    expect(panel).toContain("--sidebar-row-selected: var(--fork-flat-glass-lift-2);");
  });

  it("draws the open thread's card as a pane of glass only while the option is on", () => {
    // The plain Flat Glass card is the default (owner, 2026-12-09).
    const list = [
      `${MARKER}[data-fork-glass-selected-card="on"].dark[${FORK_THEME_ATTRIBUTE}="${COOL_DARKER_THEME}"]`,
      ":is([data-fork-thread-list], [data-fork-sprint-children])",
    ];
    // The cards round with it, all but slim shelf rows.
    expect(ruleBodyFor(themeRules, [...list, `li[data-fork-thread-shape="shelf"]`])).toContain(
      "--fork-thread-radius: var(--fork-flat-radius);",
    );
    const open = '[data-fork-thread-row][aria-current="page"]';
    const card = ruleBodyFor(themeRules, [...list, open]);
    // Focus and file-drag rings share the card's box-shadow.
    expect(card).toContain("var(--tw-ring-shadow, 0 0 #0000)");
    // A superellipse clip loses the reflection's mask, so the blur covers the title.
    expect(card).toContain("corner-shape: round;");
    expect(ruleBodyFor(themeRules, [...list, `${open}::after`])).toContain("mask:");
    // content-visibility: auto would clip the card's halo at its li.
    expect(ruleBodyFor(themeRules, [...list, `li.list-none:has(> ${open})`])).toContain(
      "content-visibility: visible;",
    );
  });

  it("states the panel's quiet ink once, as white at 65%", () => {
    const panel = ruleBodyFor(themeRules, DARKER_PANEL);
    expect(panel).toMatch(/\s--fork-glass-quiet-ink:\s*rgb\(255 255 255 \/ 65%\);/u);
    // The panel's muted channel itself stays opaque for everything else.
    expect(declarationHex(panel, "--muted-foreground")).toBe("#8a8a8a");
  });

  it("inks the opted-in sidebar chrome with the quiet ink", () => {
    const quietInk = /:\s*var\(--fork-glass-quiet-ink\);/u;
    const panel = ruleBodyFor(themeRules, DARKER_PANEL);
    expect(panel).toMatch(new RegExp(`--color-gray-400${quietInk.source}`, "u"));
    // The derived token: text-muted-foreground reads it, and restating
    // --muted-foreground below [data-app-sidebar] would not re-derive it.
    expect(
      ruleBodyFor(themeRules, [
        ...DARKER_PANEL,
        ":is( [data-fork-projects-row], [data-fork-project-section-header], [data-fork-status-section-header], [data-fork-section-label], [data-fork-thread-card-actions], [data-fork-idle-mark] )",
      ]),
    ).toMatch(new RegExp(`--contrast-muted-foreground${quietInk.source}`, "u"));
    // Thread cards read a step above it: idle titles at 80%, second lines at 75%.
    expect(panel).toMatch(/\s--fork-sidebar-card-title-receded:\s*var\(--fork-white-80\);/u);
    expect(ruleBodyFor(themeRules, [...DARKER_PANEL, "[data-fork-thread-card-meta]"])).toMatch(
      /--contrast-muted-foreground:\s*var\(--fork-white-75\);/u,
    );
    // The draft pencil is drawn at muted/70, so it takes the ink directly.
    expect(ruleBodyFor(themeRules, [...DARKER_PANEL, "[data-fork-draft-pencil]"])).toMatch(
      new RegExp(`\\scolor${quietInk.source}`, "u"),
    );
    // The footer icons ink from --sidebar-icon-color, so they take it there.
    expect(ruleBodyFor(themeRules, [...DARKER_PANEL, '[data-slot="sidebar-footer"]'])).toMatch(
      new RegExp(`--sidebar-icon-color${quietInk.source}`, "u"),
    );
    // Every hook has to exist for the rule to land on anything.
    for (const [file, hook] of [
      ["../custom/SidebarV2ChromeRows.tsx", "data-fork-projects-row"],
      ["../custom/SidebarV2ProjectGroupHeader.tsx", "data-fork-project-section-header"],
      ["../custom/SidebarV2StatusSectionHeader.tsx", "data-fork-status-section-header"],
      ["../custom/SidebarV2SectionLabel.tsx", "data-fork-section-label"],
      ["../custom/SidebarV2ThreadCardMeta.tsx", "data-fork-thread-card-meta"],
      ["../components/Sidebar.tsx", "data-fork-thread-card-actions"],
      ["../custom/SidebarV2StatusIndicator.tsx", "data-fork-idle-mark"],
      ["../custom/SidebarV2StatusIndicator.tsx", "data-fork-draft-pencil"],
    ] as const) {
      expect(readSibling(file), `${hook} in ${file}`).toContain(`${hook}=""`);
    }
    // Both of the label's render paths, the plain span and the fold button.
    expect(
      readSibling("../custom/SidebarV2SectionLabel.tsx").split('data-fork-section-label=""'),
    ).toHaveLength(3);
  });

  it("keeps gray-400 to the Gray project colour, since Glass repaints it", () => {
    // Glass redefines --color-gray-400 for the whole v2 sidebar, which is only
    // safe while nothing else in the web app draws with it.
    const srcRoot = NodeURL.fileURLToPath(new URL("..", import.meta.url));
    const users = (NodeFS.readdirSync(srcRoot, { recursive: true }) as string[])
      .filter((file) => /\.tsx?$/u.test(file) && !/\.test\.tsx?$/u.test(file))
      .filter((file) => NodeFS.readFileSync(`${srcRoot}/${file}`, "utf8").includes("gray-400"));
    expect(users).toEqual(["projectIconColors.ts"]);
  });

  it("pre-paints Glass from the palette key so the load flash matches the stage", () => {
    expect(indexHtml).toContain(COOL_DARKER_BACKGROUND);
    expect(indexHtml).toContain(
      `forkPaletteBackgrounds["cool-darker"] = "${COOL_DARKER_BACKGROUND}"`,
    );
    expect(indexHtml).toMatch(
      /theme === forkPaletteAppearance &&\s*isDark === \(forkPaletteAppearance === "dark"\) &&\s*Object\.prototype\.hasOwnProperty\.call\(forkPaletteBackgrounds, forkPalette\)/u,
    );
    expect(indexHtml).toContain('setAttribute("data-fork-theme", activeForkPalette)');
    expect(indexHtml).toMatch(
      /html\.dark\[data-fork-theme="cool-darker"\] body\s*\{[^}]*background:\s*#1d1d1d/u,
    );
    expect(indexHtml).toContain("fork:begin fork-cool-darker-theme");
  });

  it("does not leak Glass fills into light mode", () => {
    const lightRules = cssRules(theme).filter(
      (rule) => rule.selector.includes(MARKER) && !rule.selector.includes(".dark"),
    );
    for (const rule of lightRules) {
      expect(
        rule.body,
        `Glass's base declared outside a .dark scope in: ${rule.selector}`,
      ).not.toContain(COOL_DARKER_BACKGROUND);
    }
  });
});
