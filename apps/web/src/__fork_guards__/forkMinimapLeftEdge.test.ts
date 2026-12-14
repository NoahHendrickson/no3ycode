// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-minimap-left-edge`.
 *
 * The turn rail sits 12px into the chat pane. Upstream moved it to 32px for
 * every pane to clear the hidden sidebar's restore handle; a sync that takes
 * that back puts the rail beside the transcript again with the sidebar open.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { resolveTimelineMinimapHitStrip } from "../components/chat/MessagesTimeline.logic";

describe("fork-minimap-left-edge", () => {
  it.each([
    { gutter: 256, viewportLeft: 280, left: 12, width: 40 },
    { gutter: 40, viewportLeft: 280, left: 12, width: 28 },
    { gutter: 256, viewportLeft: 20, left: 12, width: 40 },
    { gutter: 256, viewportLeft: 8, left: 24, width: 40 },
    { gutter: 256, viewportLeft: 0, left: 32, width: 40 },
  ])(
    "places the rail in a pane $viewportLeft px from the window edge",
    ({ gutter, viewportLeft, left, width }) => {
      expect(resolveTimelineMinimapHitStrip(gutter, viewportLeft)).toEqual({ left, width });
    },
  );

  it("clears the restore handle where it still sits (8–24px from the window edge)", () => {
    const sidebar = NodeFS.readFileSync(
      NodeURL.fileURLToPath(new URL("../components/ui/sidebar.tsx", import.meta.url)),
      "utf8",
    );
    const handle = sidebar
      .split("\n")
      .find((line) => line.includes("fixed top-1/2 left-[") && line.includes("z-41"));
    expect(handle).toContain("left-[8px]");
    expect(handle).toContain("w-[16px]");
  });
});
