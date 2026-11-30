/**
 * Fork guard — see `.fork/customizations.yaml#fork-minimap-left-edge`.
 *
 * The turn rail sits 12px into the chat pane. Upstream moved it to 32px for
 * every pane to clear the hidden sidebar's restore handle; a sync that takes
 * that back puts the rail beside the transcript again with the sidebar open.
 */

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
});
