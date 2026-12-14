// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/README.md` §4b and
 * `.fork/customizations.yaml#fork-sidebar-type-size`.
 *
 * Remapping --text-xs / --text-sm only works when the rule is scoped to the
 * sidebar panel: a :root-only declaration would fight the whole app, and a
 * rule that evaporates in a sync silently puts the panel back on upstream's
 * 12px / 14px. The line-height pin is load-bearing too — letting it float
 * with the type size would grow the card's h-4 rows and desync the
 * contain-intrinsic-size hints.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { FORK_MARKER_ATTRIBUTE, FORK_MARKER_VALUE } from "../custom/forkMarker";
import { cn } from "../lib/utils";
import { cssRules } from "./cssRules";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const MARKER = `:root[${FORK_MARKER_ATTRIBUTE}="${FORK_MARKER_VALUE}"]`;
const theme = readSibling("../theme.custom.css");
const sidebarLayout = readSibling("../components/AppSidebarLayout.tsx");
const canonicalSidebarPath = NodeURL.fileURLToPath(
  new URL("../components/Sidebar.tsx", import.meta.url),
);
const orphanedSidebarPath = NodeURL.fileURLToPath(
  new URL("../components/SidebarV2.tsx", import.meta.url),
);

const TEXT_SIZE_PROPS = [
  "--text-xs",
  "--text-xs--line-height",
  "--text-sm",
  "--text-sm--line-height",
] as const;

function declarationValue(body: string, prop: string): string | null {
  const pattern = new RegExp(`${prop.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}:\\s*([^;]+);`, "u");
  return pattern.exec(body)?.[1]?.trim() ?? null;
}

/** Every leaf rule that declares any of the remapped text-size props. */
function textSizeRules() {
  return cssRules(theme).filter((rule) =>
    TEXT_SIZE_PROPS.some((prop) => declarationValue(rule.body, prop) !== null),
  );
}

describe("fork guard: fork-sidebar-type-size", () => {
  it("mounts one canonical Sidebar V2 path and stamps its palette selector", () => {
    expect(NodeFS.existsSync(canonicalSidebarPath)).toBe(true);
    expect(NodeFS.existsSync(orphanedSidebarPath)).toBe(false);
    expect(sidebarLayout).toContain('import ThreadSidebar from "./Sidebar";');
    expect(sidebarLayout).not.toContain('from "./SidebarV2"');
    expect(sidebarLayout).toContain("<ThreadSidebar routeReveal={sidebarRouteReveal} />");
    // Upstream deleted the legacy sidebar (#26238), so the panel is always v2.
    expect(sidebarLayout).toContain('data-sidebar-version="v2"');
    expect(sidebarLayout).toMatch(
      /fork:begin fork-sidebar-type-size[\s\S]*data-sidebar-version[\s\S]*fork:end fork-sidebar-type-size/u,
    );
  });

  it("remaps sidebar body type to 13px on a 16px line, scaled by Sidebar font size", () => {
    const panel = textSizeRules().find((rule) =>
      rule.selector.includes('[data-sidebar-version="v2"]'),
    );
    expect(panel, "expected a panel-scoped text-size rule").toBeDefined();
    const size = "calc(var(--fork-sidebar-px) * 13)";
    expect(declarationValue(panel?.body ?? "", "--text-xs")).toBe(size);
    expect(declarationValue(panel?.body ?? "", "--text-xs--line-height")).toBe("calc(16 / 13)");
    expect(declarationValue(panel?.body ?? "", "--text-sm")).toBe(size);
    expect(declarationValue(panel?.body ?? "", "--text-sm--line-height")).toBe("calc(16 / 13)");
  });

  it("scopes every text-size remap to the sidebar panel", () => {
    // A bare :root { --text-xs: … } would resize the whole app. Every remap sits under the
    // sidebar panel, or the chat stream (and the banner cards above the composer, the / and @
    // menu among them) for its own size setting (fork-typography-settings), or the conversation's
    // cards, which read at that size wherever they sit (fork-thread-launch-cards).
    const rules = textSizeRules();
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      expect(rule.selector, `text-size remap leaked outside the panel: ${rule.selector}`).toMatch(
        /\[data-sidebar-version=|\[data-timeline-root\]$|\[data-fork-composer-banners\]$|\[data-composer-command-drawer\]$|\[data-fork-pending-user-input\]\s*\)$/u,
      );
      expect(rule.selector).toContain(MARKER);
    }
  });
});

describe("cn keeps the sidebar type sizes", () => {
  // Upstream deleted lib/utils.test.ts (#49319); a text-sidebar-* class merged as a colour would drop the size.
  it("keeps the sidebar label size next to a text color", () => {
    expect(cn("text-sidebar-label text-muted-foreground")).toBe(
      "text-sidebar-label text-muted-foreground",
    );
  });
});
