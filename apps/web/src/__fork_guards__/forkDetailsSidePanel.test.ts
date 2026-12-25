/** Fork guard — see `.fork/customizations.yaml#fork-details-side-panel`. */

import { describe, expect, it } from "vite-plus/test";

import chatView from "../components/ChatView.tsx?raw";
import { stageFitsDetailsPanel } from "../custom/bots/stagePanels";

describe("fork guard: fork-details-side-panel", () => {
  it("docks the details only where the conversation and every open column keep their minimums", () => {
    const alone = { projectChat: false, threadsPanel: false, rightPanel: false };
    // The owner's window when the details still opened as a popover over the chat.
    expect(stageFitsDetailsPanel(918, alone)).toBe(true);
    expect(stageFitsDetailsPanel(759, alone)).toBe(false);
    expect(stageFitsDetailsPanel(918, { ...alone, rightPanel: true })).toBe(false);
    expect(stageFitsDetailsPanel(1120, { ...alone, rightPanel: true })).toBe(true);
    expect(stageFitsDetailsPanel(1120, { ...alone, threadsPanel: true, rightPanel: true })).toBe(
      false,
    );
    expect(stageFitsDetailsPanel(1079, { ...alone, projectChat: true })).toBe(false);
    expect(stageFitsDetailsPanel(1080, { ...alone, projectChat: true })).toBe(true);
  });

  it("seats them in a stage column between the conversation and the right panel, off the canvas", () => {
    expect(chatView).toMatch(/<SprintPanel[\s\S]*<ThreadDetailsDock[\s\S]*<ChatRightPanel/u);
    expect(chatView).toMatch(/<ThreadFindCanvas[\s\S]*?threadRef=\{null\}/u);
  });
});
