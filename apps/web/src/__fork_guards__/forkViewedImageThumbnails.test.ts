// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-viewed-image-thumbnails`.
 *
 * The viewed-images strip under a work-log row draws thumbnails capped at
 * 5rem tall, not upstream's 10rem. iOS draws the same strip at 80pt.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const source = NodeFS.readFileSync(
  NodeURL.fileURLToPath(new URL("../components/chat/TimelineWorkEntryRow.tsx", import.meta.url)),
  "utf8",
);

describe("fork-viewed-image-thumbnails", () => {
  it("caps viewed-image strip thumbnails at 5rem", () => {
    const strip = source.slice(source.indexOf("export function ViewedImagesTimelineRow"));
    const body = strip.slice(0, strip.indexOf("\n}\n"));
    expect(body).toContain("data-image-gallery");
    expect(body).toContain("flex-wrap");
    expect(body.match(/maxHeightRem=\{(\d+)\}/u)?.[1]).toBe("5");
  });

  it("draws the strip as thumbnails on iOS", () => {
    const feed = NodeFS.readFileSync(
      NodeURL.fileURLToPath(
        new URL("../../../mobile/src/features/threads/ThreadFeed.tsx", import.meta.url),
      ),
      "utf8",
    );
    expect(feed).toMatch(
      /entry\.type === "viewed-images"[\s\S]{0,400}<MarkdownImageThumbnailContext value>/u,
    );
  });
});
