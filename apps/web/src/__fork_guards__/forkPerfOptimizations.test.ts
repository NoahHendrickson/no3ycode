// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const repoRoot = NodePath.resolve(
  NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)),
  "../../../..",
);

const readRepoFile = (relativePath: string) =>
  NodeFS.readFileSync(NodePath.join(repoRoot, relativePath), "utf8");

describe("fork-perf-optimizations", () => {
  it("registers the fork CSS optimization plugin and runtime palette sheet sync", () => {
    const viteConfig = readRepoFile("apps/web/vite.config.ts");
    const forkTheme = readRepoFile("apps/web/src/custom/forkTheme.ts");
    expect(viteConfig).toContain("forkCssOptimize(");
    expect(forkTheme).toContain("syncForkPaletteSheets(activePalette)");
  });

  it("avoids synchronous full-list layout reads in Sidebar.shiftGuard when children are unchanged", () => {
    const shiftGuard = readRepoFile("apps/web/src/components/Sidebar.shiftGuard.ts");
    expect(shiftGuard).toContain("hasSameChildren()");
    expect(shiftGuard).toContain("requestAnimationFrame");
  });

  it("skips prompt-only composer writes in model reconciliation and eliminates keystroke double-renders", () => {
    const store = readRepoFile("apps/web/src/composerDraftStore.ts");
    const composer = readRepoFile("apps/web/src/components/chat/ChatComposer.tsx");
    expect(store).toContain("draftModelPicksEqual(");
    expect(composer).not.toContain("setCursorClampedFor(");
  });

  it("keeps No3yBeadRing off Reanimated withRepeat and uses native Animated driver", () => {
    const beadRing = readRepoFile("apps/mobile/fork/No3yBeadRing.tsx");
    expect(beadRing).not.toContain("react-native-reanimated");
    expect(beadRing).toContain("useNativeDriver: true");
    expect(beadRing).toContain("beadRingSpriteStripPath");
  });

  it("keeps hidden iOS tabs and bottom dock off global thread subscriptions and skips duplicate Home list work", () => {
    const dock = readRepoFile("apps/mobile/fork/No3yBottomNav.tsx");
    const home = readRepoFile("apps/mobile/src/features/home/HomeScreen.tsx");
    const chatTab = readRepoFile("apps/mobile/fork/No3yChatTab.tsx");
    const automations = readRepoFile("apps/mobile/fork/No3yAutomationsScreen.tsx");
    const newAgent = readRepoFile("apps/mobile/fork/No3yNewAgent.tsx");
    expect(dock).toContain("keyboard.height > 0");
    expect(dock).toContain("No3yBottomNavContent");
    expect(home).toContain("no3yBottomNav ? EMPTY_THREADS : props.threads");
    expect(chatTab).toContain("useAtomValueWhileVisible");
    expect(automations).toContain("useAtomValueWhileVisible");
    expect(newAgent).toContain("useAtomValueWhileVisible");
  });

  it("avoids ThreadFeed thread-open extraData churn and broken AssistantMarkdownContent memo", () => {
    const feed = readRepoFile("apps/mobile/src/features/threads/ThreadFeed.tsx");
    expect(feed).not.toContain("no3yListReady:");
    expect(feed).toContain("markNo3yFeedListReady(");
    expect(feed).toContain("citationThreadId={props.threadId}");
    expect(feed).toContain("no3ySubagentThreadId={props.threadId}");
  });
});
