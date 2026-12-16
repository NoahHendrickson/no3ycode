// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-split-threads`.
 *
 * The split lives in custom/splitThreads, but it only works through three
 * fenced seams in upstream files: ThreadRouteView handing every chat view
 * through the panes, ChatView keeping window-level input to the focused
 * pane, and the sidebar painting pairs and taking card drops. Each seam
 * compiles on its own if a sync drops another, so they are pinned here.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const routeView = readSibling("../components/ThreadRouteView.tsx");
const chatView = readSibling("../components/ChatView.tsx");
const sidebar = readSibling("../components/Sidebar.tsx");
const dictation = readSibling("../custom/voice/forkDictation.ts");
// Upstream moved the stash shortcut into useComposerStash (registerCommands).
const composerStash = readSibling("../components/chat/useComposerStash.ts");
const questionCard = readSibling("../custom/useComposerPendingUserInputCard.ts");
const threadFind = readSibling("../components/chat/useThreadFind.ts");
const panes = readSibling("../custom/splitThreads/SplitThreadPanes.tsx");

describe("fork guard: fork-split-threads", () => {
  it("routes every chat view through the split panes", () => {
    expect(routeView).toMatch(
      /fork:begin fork-split-threads[\s\S]*?<SplitThreadPanes\s+layout=\{splitLayout\}\s+focusedRef=\{routeThreadRef\}[\s\S]*?focusedView=\{view\}\s*\/>[\s\S]*?fork:end fork-split-threads/u,
    );
    // Upstream's bare {view} must not come back beside it, or the focused
    // ChatView would render twice.
    expect(routeView).not.toMatch(/^\s*\{view\}\s*$/mu);
  });

  it("keeps window-level input to the focused pane", () => {
    expect(chatView).toContain("const splitPane = useSplitPane();");
    expect(chatView).toContain("const ownsGlobalInput = useOwnsGlobalInput();");
    expect(chatView).toMatch(/enabled:\s*activeThreadId !== null &&[\s\S]{0,200}ownsGlobalInput,/u);
    // Effects that listen on the window or take focus on their own guard on
    // the pane: the snap-shot focus subscription, the timeline scroll keys,
    // thread-switch and window-focus refocus, menu actions and paste-to-focus.
    // Upstream also gates them off inside a side chat pane (`embedded`).
    expect(chatView).toMatch(
      /splitPane\.focused && !embedded && !poppedOut\s*\?[\s\S]{0,80}subscribeSnapShotComposerFocus/u,
    );
    // The timeline scroll keys moved to timelineViewport's registerCommands observer,
    // which only releases live follow; both panes may hear it harmlessly.
    expect(chatView.match(/if \(!splitPane\.focused\) return;/gu)?.length).toBe(2);
    // Thread-open focus moved into upstream's useFocusComposerOnThreadOpen; the pane
    // check rides the callback so focus moving into a pane never re-runs the restore.
    expect(chatView).toContain("if (splitPane.focused) focusComposerStable();");
    expect(chatView).toContain("splitPane.focused && !embedded ? activeThreadId : null,");
    // The focus primitive itself stays ungated: a pane's own controls use it.
    expect(chatView).toMatch(
      /const \{ focusComposer: focusComposerStable, scheduleComposerFocus: scheduleComposerFocusStable \} =\s*useComposerFocus\(composerRef\);/u,
    );
    // An embedded side chat inherits its parent's pane but is not in the pair.
    expect(chatView).toMatch(
      /const splitAgentToggle =\s*!isDraftHeroState &&[\s\S]{0,120}!embedded &&/u,
    );
    // Global singletons and broadcasts: the PR-link dialog and palette find.
    expect(chatView).toContain(
      "{splitPane.focused && !embedded ? <LinkPullRequestDialogHost /> : null}",
    );
    // Upstream replaced the find broadcast with openThreadFind(threadKey) on the
    // palette's active thread, which is the focused pane's; nothing to gate.
    expect(threadFind).not.toContain("subscribeThreadFindOpen");
    // One rule for every fork hook with a window listener: focused, and not behind Settings or Usage.
    expect(readSibling("../custom/splitThreads/splitPaneContext.ts")).toContain(
      "return useSplitPane().focused && !use(BackgroundThreadContext);",
    );
    expect(dictation).toContain("const ownsInput = useOwnsGlobalInput();");
    // The tap goes to the live session, then the composer holding focus, then the input owner.
    expect(dictation).toContain("all.find((target) => target.ownsInput())");
    // A recording left running in a pane that loses focus finishes there.
    expect(dictation).toContain(
      "if (!ownsInput) latest.current.dictation.settleWithoutControls();",
    );
    expect(dictation).toMatch(
      /settleWithoutControls: \(\) => \{\s*if \(state\.phase === "recording"\) void speech\.stop\(\);/u,
    );
    // Each slot owns its ChatView's composer ref; the palette reads the focused one.
    expect(panes).toMatch(/ComposerHandleContext value=\{props\.composerRef\}/u);
    expect(panes).toContain('Object.defineProperty(paletteComposerRef, "current"');
    // Workspace focus recovery looks areas up by name. Without this, a dictation freezing the
    // focused editor recovered into the other pane's composer, and the route followed it.
    expect(panes).toContain('data-workspace-unavailable={state.focused ? undefined : "true"}');
    // So docking a window that owns input hands it the route, or its panel never gets focus.
    expect(panes).toMatch(
      /pair\(focusedRef, floatingRef\);\s*if \(floatOwnsInput && floatRoute !== null\)\s*void navigateToPane\(navigate, floatingRef, floatRoute\);/u,
    );
    // The panel's focus request lands only because it retries when the docked pane's marker clears.
    expect(readSibling("../lib/workspaceFocus.ts")).toContain(
      'attributeFilter: ["inert", "aria-hidden", "data-workspace-unavailable"]',
    );
    // Children with their own window listeners: the stash shortcut and the
    // pending question's digit answers.
    expect(composerStash).toMatch(
      /fork:begin fork-split-threads[\s\S]*?if \(!embedded && !ownsGlobalInput\) return;[\s\S]*?composer\.stash/u,
    );
    expect(questionCard).toContain(
      "numberKeys && activeQuestion && !responseDisabled && ownsInput",
    );
  });

  it("offers the split toggle in the header, just before the details toggle", () => {
    const header = readSibling("../custom/splitThreads/SplitPaneHeaderControls.tsx");
    expect(chatView).toMatch(
      /fork:begin fork-split-threads[\s\S]*?<SplitAgentToggle[\s\S]*?fork:end fork-split-threads/u,
    );
    expect(chatView).toContain("splitAgentToggle={splitAgentToggle}");
    // Split agent only where the composer was; a provider-native subagent keeps Unsplit in a pair.
    expect(chatView).toContain(
      "splitAgentToggleShown(splitPane, isServerThread && composerMounted)",
    );
    expect(header).toMatch(
      /\{props\.splitAgentToggle\}\s*<div[^>]*>\s*\{props\.panelToggleControls\}/u,
    );
    expect(chatView).not.toMatch(/const composerContextTrailing =[^;]*SplitAgent/u);
    // A draft in a split is a plain empty thread, not the new-agent screen.
    expect(chatView).toMatch(
      /const draftHeroEligible = resolveDraftHeroState\([\s\S]*?const splitDraftAsThread = splitPane\.split && splitPane\.canSplit;\s*const isDraftHeroState = !splitDraftAsThread && draftHeroEligible;/u,
    );
    // ...that offers starters instead of the empty-thread line...
    expect(chatView).toMatch(/\{splitDraftStartersShown \? \(\s*<SplitDraftStarters\b/u);
    expect(chatView).toMatch(/hideEmptyPlaceholder=\{[^}]*splitDraftStartersShown/u);
    const starters = readSibling("../custom/splitThreads/SplitDraftStarters.tsx");
    expect(starters).toContain('"Review this branch"');
    expect(starters).toContain('"Start the dev server"');
    // ...with the started header rule...
    expect(chatView).toContain(
      'data-fork-thread-started={isLocalDraftThread && !splitDraftAsThread ? undefined : ""}',
    );
    // ...that still shows the workspace (project, branch, worktree) it shares with its partner.
    expect(chatView).toMatch(/isDraftHeroState: draftHeroEligible,/u);
  });

  it("paints pairs and takes card drops in the sidebar", () => {
    expect(sidebar).toContain("const renderOneThreadRow = (");
    // One model decides what paints, the keyboard order and the drop targets.
    expect(sidebar).toMatch(/const splitModel = useMemo\([\s\S]*?buildSidebarSplitModel\(/u);
    expect(sidebar).toMatch(/const renderThreadRow = \([\s\S]*?splitModel\.rows\.get\(/u);
    expect(sidebar).toMatch(/splitModel\.order\s*(\/\*[\s\S]*?\*\/\s*)?\.map\(/u);
    expect(sidebar).toContain(
      "canPair: (threadKey) => !dockActive && splitModel.pairable.has(threadKey),",
    );
    expect(sidebar).toContain("{...splitDropProps}");
    expect(sidebar).toContain("splitThreadDragSourceProps(threadKey,");
    // An open pair is one item: its row paints the open fill and its cards leave it alone.
    expect(sidebar).toContain("active={pairOpen}");
    expect(sidebar).toContain("onOpenSplitPair: pairOpen,");
    expect(sidebar).toContain("const onOpenGroup = props.onOpenSplitPair === true ||");
    expect(sidebar).toContain("onOpenPair: onOpenGroup,");
    // The docked thread's card marks it beside the pin glyph, ahead of the status mark.
    expect(sidebar).toContain("const docked = useThreadDocked(threadRef);");
    expect(sidebar).toMatch(
      /\{pinIndicator\}[\s\S]{0,300}\{docked \? <SidebarDockedMark \/> : null\}[\s\S]{0,1200}<SidebarV2StatusMark/u,
    );
  });
});
