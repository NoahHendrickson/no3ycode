// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-quiet-transcript`.
 *
 * Pins that a sprint's or coordinator's iPhone transcript folds and places the quieted feed, which
 * an upstream sync of the feed could silently drop, and that web still reads its quiet rules from
 * the shared client-runtime module rather than a copy of its own.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const read = (path: string) =>
  NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(path, import.meta.url)), "utf8");

const feed = read("../../../mobile/src/features/threads/ThreadFeed.tsx");
const quietWakes = read("../custom/bots/quietBotWakes.ts");
const quietCompactions = read("../custom/forkQuietCompaction.logic.ts");

describe("fork-quiet-transcript", () => {
  it("folds and places a host's quieted feed on the iPhone", () => {
    expect(feed).toMatch(/no3yQuietFeed\(\s*sourceFeed,\s*threadHost,/u);
    expect(feed).toMatch(/useThreadFeedPresentation\(\s*no3yFeedProps,/u);
    expect(feed).toMatch(/no3yHostFeed,[\s\S]{0,120}no3yQuiet\?\.quietRunIds,/u);
  });

  it("reads web's quiet wakes and compactions through the shared rules", () => {
    expect(quietWakes).toContain('from "@t3tools/client-runtime/fork-quiet-transcript"');
    expect(quietWakes).toContain("forkQuietWakes(");
    expect(quietCompactions).toContain('from "@t3tools/client-runtime/fork-quiet-transcript"');
  });
});
