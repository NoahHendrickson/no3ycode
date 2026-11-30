// @effect-diagnostics nodeBuiltinImport:off
/**
 * Fork guard — see `.fork/customizations.yaml#fork-quiet-transcript`.
 *
 * Pins that a sprint's or coordinator's iPhone transcript gets the quieted feed, which an upstream
 * sync of the thread screen could silently drop, and that web still reads its quiet rules from
 * the shared client-runtime module rather than a copy of its own.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const read = (path: string) =>
  NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(path, import.meta.url)), "utf8");

const screen = read("../../../mobile/src/features/threads/ThreadDetailScreen.tsx");
const quietWakes = read("../custom/bots/quietBotWakes.ts");
const quietCompactions = read("../custom/forkQuietCompaction.logic.ts");

describe("fork-quiet-transcript", () => {
  it("hands the iPhone's ThreadFeed a host's quieted feed", () => {
    expect(screen).toMatch(/no3yQuietFeed\(\s*selectedThreadFeed,\s*no3yHostKind,/u);
    expect(screen).toMatch(/<ThreadFeed[\s\S]{0,600}feed=\{no3yShownFeed\}/u);
  });

  it("reads web's quiet wakes and compactions through the shared rules", () => {
    expect(quietWakes).toContain('from "@t3tools/client-runtime/fork-quiet-transcript"');
    expect(quietWakes).toContain("forkQuietWakeRunIds(");
    expect(quietCompactions).toContain('from "@t3tools/client-runtime/fork-quiet-transcript"');
  });
});
