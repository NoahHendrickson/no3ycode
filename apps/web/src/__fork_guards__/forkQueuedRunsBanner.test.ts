// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-queued-runs-banner`.
 *
 * Queued messages are the reorderable "Queued" banner above the composer, not
 * upstream's dashed bubbles in the timeline footer.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

function read(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const chatView = read("../components/ChatView.tsx");
const composer = read("../components/chat/ChatComposer.tsx");
const banner = read("../custom/ForkQueuedRunsBanner.tsx");
const queuedRunsControl = read("../components/chat/QueuedRunsControl.tsx");
const stashStore = read("../promptStashStore.ts");
const commands = read("../../../../packages/client-runtime/src/operations/commands.ts");
const threadCommands = read("../../../../packages/client-runtime/src/state/threadCommands.ts");
const mobileThreadDetail = read("../../../mobile/src/features/threads/ThreadDetailScreen.tsx");
const mobileBanner = read("../../../mobile/fork/No3yQueuedRunsBanner.tsx");
const mobilePill = read("../../../mobile/fork/No3yStatusPill.tsx");

describe("fork-queued-runs-banner", () => {
  it("mounts the banner in the composer dock, not the timeline footer", () => {
    expect(chatView).toContain("<ForkQueuedRunsBanner");
    expect(chatView).not.toMatch(/<QueuedRunsControl\s/u);
    expect(chatView).toContain("forkQueuedRunsBanner={hasQueuedTurns ? queuedRunsControl : null}");
    const footer = chatView.slice(chatView.indexOf("const timelineFooter ="));
    expect(footer.slice(0, footer.indexOf("\n    );\n"))).not.toContain("queuedRunsControl");
    const dock = composer.slice(composer.indexOf("<ComposerBanner.Column>"));
    expect(dock.slice(0, dock.indexOf("</ComposerBanner.Column>"))).toContain(
      "{props.forkQueuedRunsBanner}",
    );
  });

  it("renders the collapsible banner with reorder, steer, edit, stash and remove", () => {
    expect(banner).toContain("<ComposerBanner.Attachment>");
    // Rendered only while expanded: its header collapses it into the chip row's pill.
    expect(banner).toContain("<ComposerBanner.ToggleIcon expanded />");
    expect(banner).toContain("onClick={() => props.onExpandedChange(false)}");
    expect(banner).toContain("useAtomCommand(threadEnvironment.reorderQueuedRun)");
    expect(banner).toContain("<GripVerticalIcon />");
    expect(banner).toContain('aria-label="Edit queued message"');
    expect(banner).toContain('aria-label="Remove queued message"');
    expect(banner).toContain('aria-label="Move queued message to stash"');
    expect(banner).toContain("await moveQueuedRunToStash({");
    expect(stashStore).toContain("unstashEntry: (entryId) => {");
    expect(banner).toContain('workflow?.canSendNow ? "Send now" : "Steer"');
  });

  it("renders queued text with upstream's parts: citation chips (#45876) and direction", () => {
    expect(queuedRunsControl).toContain("export function queuedMessageParts(");
    expect(banner).toContain("queuedMessageParts(props.text, props.environmentId)");
    expect(banner).toContain("dir={direction}");
    expect(banner).not.toContain("assistantCitationsToPlainText(");
  });

  it("decides Send now and Steer in the shared fork predicate on both clients", () => {
    expect(banner).toContain("forkQueuedRunCanSend(");
    expect(mobileBanner).toContain("forkQueueCanSend(workflow, workspaceMissing)");
    expect(mobileBanner).toContain("forkQueuedRunCanSend(");
    for (const source of [banner, mobileBanner]) {
      expect(source).toContain("startsOwnTurn");
      expect(source).not.toContain("run.freshContext");
    }
  });

  it("puts the no3y iPhone queue above the composer instead of behind the status pill", () => {
    expect(mobileThreadDetail).toContain("<No3yQueuedRunsBanner");
    expect(mobileBanner).toContain("useAtomCommand(threadEnvironment.reorderQueuedRun");
    expect(mobileBanner).toContain('workflow?.canSendNow ? "Send now" : "Steer"');
    expect(mobileBanner).toContain('title: "Move up"');
    expect(mobileBanner).toContain("<QueueGrip");
    expect(mobileBanner).toContain("<No3yGlassLayer radius={RADIUS} />");
    expect(mobilePill).toContain("queuedCount: 0,");
  });

  it("keeps the client reorder command that upstream removed", () => {
    expect(commands).toContain('type: "queued-run.reorder"');
    expect(threadCommands).toContain('threadCommand("reorder-queued-run", reorderQueuedRun)');
  });
});

describe("fork-double-enter-steer", () => {
  it("routes the new message through the banner's checked Steer action", () => {
    expect(composer).toContain('from "~/custom/useDoubleEnterSteer"');
    expect(chatView).toContain("forkSteerQueuedRun=");
    expect(banner).toContain("steerRun(queuedRunId, targetRunId)");
    expect(banner).toContain("useAtomCommand(threadEnvironment.promoteQueuedRun)");
  });
});
