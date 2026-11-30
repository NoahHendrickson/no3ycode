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
  it("keeps the rail 12px into a pane that starts right of the sidebar", () => {
    expect(resolveTimelineMinimapHitStrip(256, 280).left).toBe(12);
  });

  it("still clears the restore handle when the pane starts at the window edge", () => {
    expect(resolveTimelineMinimapHitStrip(256, 0).left).toBe(32);
  });
});
