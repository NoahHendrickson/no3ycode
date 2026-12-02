// @effect-diagnostics nodeBuiltinImport:off
// Fork guard — see `.fork/customizations.yaml#fork-outset-focus-rings`.
// A renamed upstream class, slot or attribute silently brings an inward ring
// back, so every hook in the sheet's selectors must still appear in source.

import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { FORK_MARKER_ATTRIBUTE, FORK_MARKER_VALUE } from "../custom/forkMarker";
import { cssRules } from "./cssRules";

const require = NodeModule.createRequire(import.meta.url);
const LEGEND_LIST_CONTENT_CONTAINER = "legend-list-content-container";
const SRC = NodeURL.fileURLToPath(new URL("..", import.meta.url));
const SHEET = "theme.custom.focus-rings.css";
const read = (relativePath: string) =>
  NodeFS.readFileSync(NodePath.join(SRC, relativePath), "utf8");
const rules = cssRules(read(SHEET));

function upstreamSources(): string {
  return NodeFS.readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        /\.(tsx?|css)$/u.test(entry.name) &&
        entry.name !== SHEET &&
        !entry.parentPath.includes("__fork_guards__"),
    )
    .map((entry) => NodeFS.readFileSync(NodePath.join(entry.parentPath, entry.name), "utf8"))
    .join("\n");
}

describe("fork-outset-focus-rings", () => {
  it("loads the sheet with every rule scoped under the fork marker", () => {
    expect(read("main.tsx")).toContain('import "./theme.custom.focus-rings.css"');
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      expect(rule.selector).toContain(`[${FORK_MARKER_ATTRIBUTE}="${FORK_MARKER_VALUE}"]`);
    }
    expect(rules.some((rule) => rule.body.includes("--tw-ring-shadow: 0 0 #0000"))).toBe(true);
  });

  it("still finds every upstream hook the selectors key off", () => {
    const hooks = new Set(
      rules.flatMap((rule) =>
        [
          ...rule.selector.matchAll(
            /\[class\*="([^"]+)"\]|\[data-slot="([^"]+)"\]|\[(data-[\w-]+)\]|\.([a-z][\w-]*)/gu,
          ),
        ].map((match) => match[1] ?? match[2] ?? match[3] ?? match[4] ?? ""),
      ),
    );
    hooks.delete("");
    expect(hooks.size).toBeGreaterThan(10);
    // LegendList, not our source, names the transcript's content container.
    hooks.delete(LEGEND_LIST_CONTENT_CONTAINER);
    expect(NodeFS.readFileSync(require.resolve("@legendapp/list/react"), "utf8")).toContain(
      LEGEND_LIST_CONTENT_CONTAINER,
    );
    const sources = upstreamSources();
    expect([...hooks].filter((hook) => !sources.includes(hook))).toEqual([]);
    // The slider rules copy the thumb's resting shadow from upstream.
    expect(read("index.css")).toContain(
      "box-shadow: 0 1px 2px color-mix(in srgb, var(--contrast-foreground) 12%, transparent);",
    );
  });

  it("draws every focus ring 1px in the Questions card's blue", () => {
    const root = rules.find(
      (rule) => rule.selector.trim() === `:root[${FORK_MARKER_ATTRIBUTE}="${FORK_MARKER_VALUE}"]`,
    );
    expect(root?.body).toContain("--fork-focus-ring-width: 1px");
    expect(root?.body).toContain("--fork-focus-ring-color: var(--fork-question-accent)");
    expect(rules.some((rule) => rule.selector.includes(":where(:focus-visible)"))).toBe(true);
  });

  it("leaves transcript rows room for their outside ring without moving them", () => {
    const room = (selector: string) =>
      rules.find((rule) => rule.selector.replace(/\s+/gu, " ").endsWith(selector))?.body ?? "";
    expect(room(`.messages-timeline-scroll > .${LEGEND_LIST_CONTENT_CONTAINER}`)).toContain(
      "margin-inline: calc(-1 * var(--fork-timeline-ring-room))",
    );
    expect(room(".messages-timeline-scroll .messages-timeline-row-frame")).toContain(
      "padding-inline: var(--fork-timeline-ring-room)",
    );
    expect(room("[data-timeline-root].overflow-x-clip")).toContain("overflow-x: visible");
    expect(read("components/chat/MessagesTimeline.tsx")).toContain(
      'className={cn("chat-content-lane", item.kind !== "html-render" && "overflow-x-clip")}',
    );
  });

  it("rings Basic's focused text fields with the outline, as on Flat Glass", () => {
    expect(rules.some((rule) => rule.selector.includes('[data-fork-theme="basic"]'))).toBe(false);
  });
});
