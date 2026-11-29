// @effect-diagnostics nodeBuiltinImport:off
/**
 * Fork guard — see `.fork/customizations.yaml#fork-design-lint` and `.fork/DESIGN-RULES.md`.
 *
 * One passing and one failing case per CSS and cross-file rule in `.fork/design-lint.mjs`. The
 * TSX rules are oxlint rules with their own tests in oxlint-plugin-t3code/rules/.
 */

import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { describe, expect, it } from "vite-plus/test";

// Namespace import on one line: @ts-expect-error applies to the line that follows it.
// @ts-expect-error — plain .mjs module without type declarations, like lint-owned.mjs.
import * as DesignLint from "../../../../.fork/design-lint.mjs";

interface Finding {
  readonly rule: string;
  readonly line: number;
  readonly message: string;
  readonly kind?: string;
}

const ROOT = ':root[data-fork="noahhendrickson-t3code"]';
const BASIC = `${ROOT}[data-fork-theme="basic"]`;
const INLET = `${ROOT}[data-fork-theme="inlet"]`;
const SLOTS = new Set(["button", "menu-popup"]);

const sheet = (css: string, path = "apps/web/src/theme.custom.test.css") =>
  DesignLint.loadStylesheet(path, css);

const check = (css: string): readonly Finding[] =>
  DesignLint.checkStylesheet(sheet(css), SLOTS) as readonly Finding[];

const rules = (findings: readonly Finding[]) => findings.map((finding) => finding.rule);

describe("fork guard: fork-design-lint", () => {
  describe("A1 raw colours", () => {
    it("allows raw colours in a token block, tokens and keywords elsewhere", () => {
      const css = `
        ${BASIC}.dark { --basic-ink: #ffffff; --basic-shadow: 0 1px 2px rgb(0 0 0 / 16%); }
        ${ROOT} .fork-x {
          color: var(--foreground);
          border-color: color-mix(in srgb, var(--basic-ink) 8%, transparent);
          background: rgb(from var(--background) r g b / 50%);
          outline-color: rgb(var(--fork-tint) / 8%);
          mask-image: linear-gradient(black, transparent);
          box-shadow: var(--tw-ring-shadow, 0 0 #0000);
          animation: red-pulse 2s;
        }`;
      expect(rules(check(css))).not.toContain("A1");
    });

    it("reports hex, colour functions and named colours outside a token block", () => {
      const css = `${ROOT} .fork-x {
        color: #fff;
        background: rgb(0 0 0 / 20%);
        border-color: white;
        --fork-x-ink: #333;
      }`;
      expect(rules(check(css)).filter((rule) => rule === "A1")).toHaveLength(4);
    });
  });

  describe("A2-A4 raw geometry and type", () => {
    it("allows tokens, the spacing scale, zero and hairlines", () => {
      const css = `${ROOT} .fork-x {
        border-radius: var(--radius-lg);
        padding: calc(var(--spacing) * 2) 0;
        margin-top: -1px;
        height: 1px;
        font-size: var(--text-sm);
        line-height: 1;
      }
      ${ROOT} .fork-y { line-height: calc(var(--spacing) * 4.5); }`;
      expect(rules(check(css))).toEqual([]);
    });

    it("reports px radii, px spacing and literal type", () => {
      const css = `${ROOT} .fork-x {
        border-radius: 10px;
        gap: 6px;
        min-height: calc(100% - 8px);
        font-size: 13px;
        line-height: 1.4;
      }`;
      expect(rules(check(css))).toEqual(["A2", "A3", "A3", "A4", "A4"]);
      // A condition nested in the rule styles the same elements.
      const nested = `${ROOT} .fork-x { @media (pointer: coarse) { gap: 6px; } @supports (display: grid) { color: red; } @media (hover: hover) { @supports (display: grid) { padding: 3px; } } }`;
      expect(rules(check(nested))).toEqual(["A3", "A1", "A3"]);
    });
  });

  describe("C1/C2 primitives", () => {
    it("allows tokens and paint on a primitive, and geometry on fork elements", () => {
      const css = `
        ${ROOT} [data-slot="button"] { --control-radius: 8px; }
        ${ROOT} [data-slot="button"] { color: var(--foreground); }
        ${ROOT} [data-fork-chip] { padding: var(--fork-chip-pad); }
        ${ROOT} :not([data-slot="button"]).fork-x { padding: var(--fork-chip-pad); }
        ${ROOT} [data-slot="menu-popup"] > div { height: var(--fork-row-height); }
        ${ROOT} .fork-wrapper:has(> [data-slot="menu-popup"]) { padding: var(--spacing); }
        ${ROOT} [data-slot="menu-popup"], ${ROOT} .fork-x::before { color: var(--foreground); }
        ${ROOT} [data-slot="menu-popup"], ${ROOT} .fork-x::before { display: none; }
        ${ROOT} [data-slot="menu-popup"]:has([title="::before"]) { display: none; }`;
      expect(rules(check(css))).toEqual([]);
    });

    it("reports geometry on a primitive and cancelling its own paint", () => {
      const css = `
        ${ROOT} [data-slot="button"] { border-radius: var(--fork-pill-radius); }
        ${ROOT} [data-slot="menu-popup"]::before { display: none; }
        ${ROOT} :is(button, [data-slot="button"]) { box-shadow: none; }`;
      expect(rules(check(css))).toEqual(["C1", "C2", "C2"]);
    });
  });

  describe("C6 per-theme restatements", () => {
    const run = (css: string) =>
      DesignLint.checkDuplicatedThemeBlocks([sheet(css)]) as readonly Finding[];

    it("allows one rule over several roots, and per-theme token blocks", () => {
      const css = `
        :is(${BASIC}, ${INLET}) .fork-x { background: var(--fork-x-bg); }
        ${BASIC} .fork-y, ${INLET} .fork-y { color: var(--fork-y-ink); }
        ${BASIC} { --fork-x-bg: var(--basic-lift-2); }
        ${INLET} { --fork-x-bg: var(--inlet-lift-2); }
        ${INLET}[data-fork-has-stage-card] .fork-z { color: red; }
        ${INLET}[data-fork-has-chat-column] .fork-z { color: red; }`;
      expect(run(css)).toEqual([]);
    });

    it("reports identical and same-shape restatements across theme roots", () => {
      const css = `
        ${BASIC} .fork-x { background: var(--accent); }
        ${INLET} .fork-x { background: var(--accent); }
        ${BASIC} .fork-y { color: var(--basic-text); }
        ${INLET} .fork-y { color: var(--inlet-text); }`;
      expect(run(css).map((finding) => finding.kind)).toEqual(["identical", "same-shape"]);
    });
  });

  describe("C3 theme contract", () => {
    const run = (css: string) => {
      const sheets = [sheet(css)];
      const definitions = DesignLint.buildTokenIndex(sheets);
      const consumers = [
        {
          name: "--fork-x",
          fallback: false,
          themes: ["basic-light", "inlet-cream"],
          file: "x",
          line: 1,
        },
        { name: "--fork-y", fallback: true, themes: ["basic-light"], file: "x", line: 2 },
        { name: "--tw-ring-shadow", fallback: false, themes: ["basic-light"], file: "x", line: 3 },
      ];
      return DesignLint.checkThemeContract(consumers, definitions) as readonly Finding[];
    };

    it("passes when every theme a consumer applies in defines the token", () => {
      expect(run(`${BASIC} { --fork-x: red; } ${INLET} { --fork-x: blue; }`)).toEqual([]);
    });

    it("reads definitions nested in a condition", () => {
      expect(
        run(`${BASIC} { @media (hover: hover) { --fork-x: red; } } ${INLET} { --fork-x: blue; }`),
      ).toEqual([]);
    });

    it("reports the theme a token is missing from", () => {
      const findings = run(`${BASIC} { --fork-x: red; } ${INLET}:not(.dark) { --fork-x: blue; }`);
      expect(findings.map((finding) => finding.message)).toEqual([
        "--fork-x is not defined in inlet-cream",
      ]);
    });
  });

  describe("theme matching", () => {
    it("knows which enforced themes a root compound selects", () => {
      expect(DesignLint.themesFor(`${ROOT}[data-fork-theme="basic"]:not(.dark) .x`)).toEqual([
        "basic-light",
      ]);
      expect(
        DesignLint.themesFor(
          `${ROOT}[data-fork-glass-3d="off"].dark[data-fork-theme="cool-darker"]`,
        ),
      ).toEqual(["flat-glass"]);
      expect(DesignLint.themesFor(`${ROOT}.wco[data-fork-theme="inlet"] .x`)).toEqual([
        "inlet-black",
        "inlet-cream",
      ]);
      // Cream sits on dark and Black on light (forkTheme.ts INLET_COLOR_OPTIONS).
      expect(DesignLint.themesFor(`${ROOT}.dark[data-fork-theme="inlet"] .x`)).toEqual([
        "inlet-cream",
      ]);
      expect(DesignLint.themesFor(`[data-slot="button"]`)).toHaveLength(6);
    });

    it("never blocks on a finding only Glass 3D can see", () => {
      expect(DesignLint.isBlocking({ rule: "A1", themes: ["glass-3d"] })).toBe(false);
      expect(DesignLint.isBlocking({ rule: "A1", themes: ["glass-3d", "flat-glass"] })).toBe(true);
      expect(DesignLint.isBlocking({ rule: "B5" })).toBe(true);
      // A dead attribute only Glass 3D can match stays non-blocking beside a live Basic selector.
      const glassOnly = DesignLint.checkDeadForkAttributes(
        [
          sheet(
            `${ROOT}.dark[data-fork-theme="cool-darker"]:not([data-fork-glass-3d="off"]) [data-fork-gone], ${BASIC} .fork-live { color: red; }`,
          ),
        ],
        `data-fork-theme="cool-darker" data-fork-theme="basic" data-fork-glass-3d="off"`,
      );
      expect(
        glassOnly.map((finding: Finding) => [finding.message, DesignLint.isBlocking(finding)]),
      ).toEqual([["[data-fork-gone] is set nowhere in source", false]]);
    });
  });

  describe("C5 dead selectors", () => {
    const run = (css: string, source: string) =>
      DesignLint.checkDeadForkAttributes([sheet(css)], source) as readonly Finding[];

    it("allows attributes source sets, literally or through dataset", () => {
      const css = `${ROOT} [data-fork-chip="solo"] { color: red; } ${ROOT} [data-fork-morphing] { color: red; } ${ROOT} [data-fork-k=foo\\.bar] { color: red; } ${ROOT} [data-fork-k=foo\\2e bar] { color: red; }`;
      const source = `<div data-fork-chip={solo ? "solo" : "pair"} data-fork-k="foo.bar" />; trigger.dataset.forkMorphing = "";`;
      expect(run(css, source)).toEqual([]);
    });

    it("reports an attribute or a value nothing sets", () => {
      const css = `${ROOT} [data-fork-gone] { color: red; } ${ROOT} [data-fork-chip="trio"] { color: red; } ${ROOT} [data-fork-chip=quad] { color: red; }`;
      // A bare `data-fork-${name}` template names no family, so it must not excuse every attribute.
      const source = `<div data-fork-chip="solo" />; el.setAttribute(\`data-fork-\${name}\`, "");`;
      expect(run(css, source).map((finding) => finding.message)).toEqual([
        "[data-fork-gone] is set nowhere in source",
        '[data-fork-chip="trio"]: no source sets "trio"',
        '[data-fork-chip="quad"]: no source sets "quad"',
      ]);
    });
  });

  describe("B5 stories", () => {
    it("finds exported components and the names a story imports", () => {
      const source = `
export function ForkChip() {}
export const ForkRow = memo(function ForkRow() {});
export const ForkBadge = props => null;
export const ForkDot = _props => null;
export const FORK_LEVELS = ([1, 2]);
export function ForkThemeProvider() {}
function Local() {}`;
      expect(
        DesignLint.exportedComponents(source).map((entry: { name: string }) => entry.name),
      ).toEqual(["ForkChip", "ForkRow", "ForkBadge", "ForkDot"]);
      const story = `import { ForkChip, type ForkChipProps } from "~/custom/ForkChip";\nimport { Button } from "~/components/ui/button";`;
      expect([...DesignLint.storyImports(story)]).toEqual(["ForkChip", "ForkChipProps"]);
    });

    it("checks each exemption's kind and what a wrapper draws", () => {
      const exempt = (name: string, kind: string, wraps?: string) => ({
        rule: "B5",
        file: "apps/web/src/custom/ForkRow.tsx",
        name,
        kind,
        reason: kind,
        ...(wraps === undefined ? {} : { wraps }),
      });
      const storied = new Set(["ForkLiveRowView", "PetalDigest"]);
      const file = `import { SettingsRow } from "~/components/settings/settingsLayout";
import { ForkChip } from "~/custom/ForkChip";`;
      const flagged = (entries: ReadonlyArray<ReturnType<typeof exempt>>) =>
        (DesignLint.checkB5Exemptions(entries, storied, () => file) as readonly Finding[]).map(
          (finding) => finding.message.split(" ")[0],
        );
      expect(
        flagged([
          exempt("ForkThreadRow", "section"),
          exempt("ForkCloseButton", "page layout"),
          exempt("ForkMergeChip", "route page"),
          exempt("ForkThreadList", "section"),
          exempt("ForkOddOne", "layout-ish"),
          exempt("ForkLiveRow", "wrapper", "ForkLiveRowView"),
          exempt("ForkRenamedRow", "wrapper", "ForkRenamedRowView"),
          exempt("ForkUnnamedRow", "wrapper"),
          exempt("ForkDigestPart", "part", "PetalDigest"),
          exempt("ForkSettingsRow", "upstream wrapper", "SettingsRow"),
          exempt("ForkChipRow", "upstream wrapper", "ForkChip"),
        ]),
      ).toEqual([
        "ForkThreadRow",
        "ForkCloseButton",
        "ForkMergeChip",
        "ForkOddOne",
        "ForkRenamedRow",
        "ForkUnnamedRow",
        "ForkChipRow",
      ]);
    });
  });

  describe("B6 Figma kit stamps", () => {
    const STORY = "apps/fork-storybook/stories/fork/Chip.stories.tsx";
    const hash = DesignLint.storyHash("a");
    const findings = (hashes: Map<string, string>, stamped: Record<string, unknown>) =>
      (DesignLint.checkFigmaStamps(hashes, stamped) as readonly Finding[]).map(
        (finding) => finding.message,
      );
    const current = new Map([[STORY, hash]]);

    it("passes a stamp naming a kit node or a reason until its story changes", () => {
      expect(findings(current, { [STORY]: { hash, node: "563:10388" } })).toEqual([]);
      const reasoned = { hash, node: null, reason: "a story-only specimen" };
      expect(findings(current, { [STORY]: reasoned })).toEqual([]);
      expect(findings(new Map([[STORY, "b"]]), { [STORY]: reasoned })[0]).toMatch(/changed since/);
      expect(findings(current, {})[0]).toMatch(/^new story/);
      expect(findings(new Map(), { [STORY]: reasoned })[0]).toMatch(/deleted story/);
    });

    it("fails a stamp with neither a kit node nor a reason", () => {
      for (const stamp of [
        hash,
        null,
        { hash },
        { hash, node: null },
        { hash, node: null, reason: " " },
        { hash, node: "Thread hook row" },
      ]) {
        expect(findings(current, { [STORY]: stamp })[0]).toMatch(/no kit node and no reason/);
      }
    });

    it("stamps only story files at the kit node named, and drops a deleted story's stamp", () => {
      const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "figma-stamps-"));
      try {
        const write = (path: string, text: string) => {
          NodeFS.mkdirSync(NodePath.dirname(NodePath.join(root, path)), { recursive: true });
          NodeFS.writeFileSync(NodePath.join(root, path), text);
        };
        const gone = "apps/fork-storybook/stories/fork/Gone.stories.tsx";
        write(STORY, "a");
        write("README.md", "readme");
        const goneStamp = { hash: "0", node: null, reason: "gone" };
        write(".fork/figma-kit.json", JSON.stringify({ [gone]: goneStamp }));
        const stamped = () =>
          JSON.parse(NodeFS.readFileSync(NodePath.join(root, ".fork/figma-kit.json"), "utf8"));

        expect(() => DesignLint.stampFigma(root, ["README.md"], { node: "1:2" })).toThrow(
          /is not a story/,
        );
        expect(() => DesignLint.stampFigma(root, [STORY])).toThrow(/--node/);
        expect(stamped()).toEqual({ [gone]: goneStamp });
        expect(DesignLint.stampFigma(root, [STORY, gone], { node: "563-10388" })).toEqual({
          stamped: 1,
          dropped: 1,
        });
        expect(stamped()).toEqual({ [STORY]: { hash, node: "563:10388" } });
        DesignLint.stampFigma(root, [STORY], { reason: "a story-only specimen" });
        expect(stamped()).toEqual({
          [STORY]: { hash, node: null, reason: "a story-only specimen" },
        });
      } finally {
        NodeFS.rmSync(root, { recursive: true, force: true });
      }
    });

    it("asks for a kit check when a component the story imports, or its CSS, changes", () => {
      const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "figma-components-"));
      try {
        const write = (path: string, text: string) => {
          NodeFS.mkdirSync(NodePath.dirname(NodePath.join(root, path)), { recursive: true });
          NodeFS.writeFileSync(NodePath.join(root, path), text);
        };
        const story = `import { ForkChip } from "~/custom/ForkChip";\nimport { ForkMark } from "../../../web/src/custom/ForkMark";\nimport * as Icons from "~/custom/icons/shim";\nimport { cn } from "~/lib/utils";`;
        write(STORY, story);
        write("apps/web/src/custom/ForkChip.tsx", "export function ForkChip() {}");
        write("apps/web/src/custom/ForkChip.css", "[data-fork-chip] {}");
        write("apps/web/src/custom/ForkMark.tsx", "export function ForkMark() {}");
        write("apps/web/src/custom/icons/shim.tsx", "export const A = 1;");
        write("apps/web/src/lib/utils.ts", "export const cn = () => '';");
        write(".fork/figma-kit.json", "{}");
        DesignLint.stampFigma(root, [STORY], { node: "1:2" });
        expect(DesignLint.checkFigma(root)).toEqual([]);

        write("apps/web/src/lib/utils.ts", "export const cn = () => 'x';");
        expect(DesignLint.checkFigma(root)).toEqual([]);
        write("apps/web/src/custom/ForkChip.tsx", "export function ForkChip() { return 1; }");
        expect((DesignLint.checkFigma(root) as readonly Finding[])[0]?.message).toMatch(
          /changed since/,
        );
        DesignLint.stampFigma(root, [STORY], { node: "1:2" });
        write("apps/web/src/custom/ForkChip.css", "[data-fork-chip] { color: red }");
        expect((DesignLint.checkFigma(root) as readonly Finding[])[0]?.message).toMatch(
          /changed since/,
        );
        // A component imported by a relative path counts as well as one by the alias.
        DesignLint.stampFigma(root, [STORY], { node: "1:2" });
        write("apps/web/src/custom/ForkMark.tsx", "export function ForkMark() { return 1; }");
        expect((DesignLint.checkFigma(root) as readonly Finding[])[0]?.message).toMatch(
          /changed since/,
        );
        // So does a namespace import (Icons.stories.tsx reads the icon shim this way).
        DesignLint.stampFigma(root, [STORY], { node: "1:2" });
        write("apps/web/src/custom/icons/shim.tsx", "export const A = 2;");
        expect((DesignLint.checkFigma(root) as readonly Finding[])[0]?.message).toMatch(
          /changed since/,
        );
      } finally {
        NodeFS.rmSync(root, { recursive: true, force: true });
      }
    });
  });

  describe("suppressions", () => {
    const css = (reason: string) => `${ROOT} .fork-x {
  /* design-lint-disable-next-line A3${reason} */
  gap: 6px;
  /* design-lint-disable-next-line A2 -- nothing to hide */
  color: var(--foreground);
}`;
    const run = (text: string) => {
      const stylesheet = sheet(text);
      return DesignLint.applySuppressions(DesignLint.checkStylesheet(stylesheet, SLOTS), [
        stylesheet,
      ]) as readonly Finding[];
    };

    it("hides a finding the comment names and gives a reason for", () => {
      expect(rules(run(css(" -- the Figma gap")))).toEqual(["S2"]);
      // Each id in a list must suppress something.
      expect(run(css(", A1 -- the Figma gap")).map((finding) => finding.message)).toContain(
        "nothing to suppress for A1",
      );
    });

    it("reports a suppression without a reason", () => {
      expect(rules(run(css("")))).toEqual(["S1", "S2"]);
    });
  });
});
