// @effect-diagnostics nodeBuiltinImport:off
/**
 * Fork guard — see `.fork/customizations.yaml#no3y-sprint-transcript-rows`.
 *
 * Pins where the iPhone's sprint and coordinator transcripts draw their thread rows, which an
 * upstream sync of the feed could silently drop: only a host places them, a reply draws its rows
 * above its actions, and standing rows render as their own feed entry.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const read = (path: string) =>
  NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(path, import.meta.url)), "utf8");

const feed = read("../../../mobile/src/features/threads/ThreadFeed.tsx");
const pending = read("../../../mobile/src/features/threads/pending-thread-feed.ts");

describe("no3y-sprint-transcript-rows", () => {
  it("places thread rows only in a sprint's or coordinator's feed", () => {
    expect(feed).toMatch(/const threadHost = useNo3yHostKind\(/u);
    expect(feed).toMatch(/threadHost === null\s*\?\s*no3yPresentedFeed\s*:\s*placeThreadRows\(/u);
  });

  it("holds a host's thread family while its transcript is in view", () => {
    expect(feed).toMatch(
      /useNo3yHostFamily\(\s*no3yHeldHostFamily\([\s\S]{0,200}host: threadHost !== null, focused/u,
    );
  });

  it("draws a reply's rows before its actions, and standing rows on their own", () => {
    expect(feed).toMatch(
      /<No3yThreadRowList rows=\{entry\.no3yThreadRows\} \/>[\s\S]{0,400}<ReplyActionsReveal/u,
    );
    expect(feed).toMatch(/entry\.type === "no3y-thread-rows"/u);
    expect(pending).toMatch(/\|\s*No3yThreadRowsFeedEntry;/u);
  });
});
