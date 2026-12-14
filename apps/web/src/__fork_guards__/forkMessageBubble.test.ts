// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-message-bubble-shape`.
 *
 * The bubble's shape lives in fenced classes, its lift in one per-theme token.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { FORK_MARKER_ATTRIBUTE, FORK_MARKER_VALUE } from "../custom/forkMarker";
import { cssRules } from "./cssRules";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const MARKER = `:root[${FORK_MARKER_ATTRIBUTE}="${FORK_MARKER_VALUE}"]`;
const rules = cssRules(readSibling("../theme.custom.css"));

describe("fork guard: fork-message-bubble-shape", () => {
  it("rounds and pads the sent bubble in its classes", () => {
    const row = readSibling("../components/chat/TimelineUserMessageRow.tsx");
    expect(row).toContain('"relative min-w-0 max-w-[80%] rounded-xl text-message-foreground"');
    expect(row).toContain('"min-w-0 max-w-[80%] rounded-xl bg-message text-message-foreground"');
    expect(row).toContain('&& "px-4 py-2"');
  });

  it("lifts the bubble 3% on Flat Glass and dark Basic", () => {
    const lift = rules.find((rule) => rule.body.includes("--fork-message-bubble-lift:"));
    const scope = lift?.selector.replace(/\s+/gu, " ") ?? "";
    expect(scope).toContain(`${MARKER}.dark[data-fork-theme="cool-darker"]`);
    expect(scope).toContain(`${MARKER}[data-fork-theme="basic"].dark`);
    expect(lift?.body).toMatch(/--fork-message-bubble-lift:\s*3%/u);
  });
});
