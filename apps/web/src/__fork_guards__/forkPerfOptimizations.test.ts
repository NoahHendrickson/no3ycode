// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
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

  it("eliminates composer keystroke double-renders", () => {
    const composer = readRepoFile("apps/web/src/components/chat/ChatComposer.tsx");
    expect(composer).not.toContain("setCursorClampedFor(");
  });

  it("keeps No3yBeadRing off Reanimated withRepeat and uses native Animated driver", () => {
    const beadRing = readRepoFile("apps/mobile/fork/No3yBeadRing.tsx");
    expect(beadRing).not.toContain("react-native-reanimated");
    expect(beadRing).toContain("useNativeDriver: true");
    expect(beadRing).toContain("beadRingSpriteStripPath");
  });

  it("keeps hidden iOS tabs and bottom dock off global thread subscriptions", () => {
    const dock = readRepoFile("apps/mobile/fork/No3yBottomNav.tsx");
    const chatTab = readRepoFile("apps/mobile/fork/No3yChatTab.tsx");
    const automations = readRepoFile("apps/mobile/fork/No3yAutomationsScreen.tsx");
    const newAgent = readRepoFile("apps/mobile/fork/No3yNewAgent.tsx");
    expect(dock).toContain("const covered = useSoftKeyboardShowing()");
    expect(dock).toContain("useAtomValueWhileVisible(steadyNavigationThreadShellsAtom, !covered)");
    expect(dock).toContain("useThreadListNow(threads, !covered)");
    expect(chatTab).toContain("useAtomValueWhileVisible");
    expect(automations).toContain("useAtomValueWhileVisible");
    expect(newAgent).toContain("useAtomValueWhileVisible");
  });

  it("keeps AssistantMarkdownContent memo on flat props", () => {
    const feed = readRepoFile("apps/mobile/src/features/threads/ThreadFeed.tsx");
    expect(feed).toContain("citationThreadId={props.threadId}");
    expect(feed).toContain("no3ySubagentThreadId={props.threadId}");
  });

  it("keeps iOS thread switching free of full-list and full-stack re-render storms", () => {
    const feed = readRepoFile("apps/mobile/src/features/threads/ThreadFeed.tsx");
    const places = readRepoFile("apps/mobile/fork/no3yTimelineCards.tsx");
    const host = readRepoFile("apps/mobile/src/features/threads/ThreadScreenHost.tsx");
    const voice = readRepoFile("apps/mobile/src/features/voice-input/voiceInputSession.ts");
    const sheet = readRepoFile("apps/mobile/fork/No3yHostThreadsSheet.tsx");
    const home = readRepoFile("apps/mobile/src/features/home/HomeScreen.tsx");
    expect(feed).toContain("createShallowStable");
    expect(feed).toContain("ClearRetainedMediaOnBlur");
    expect(places).toContain("No3yListReadyContext");
    expect(places).toContain("FocusedThreadPrDemand");
    expect(host).toContain("ThreadScreenHeaderOutlet");
    expect(host).toContain("ThreadScreenBodyOutlet");
    expect(host).toContain("getHeader:");
    expect(host).toContain("getBody:");
    expect(voice).toContain("ownerFocused:");
    expect(sheet).toContain("useNo3yHostChildren");
    expect(sheet).toContain("useNo3ySwipeRowActivation");
    expect(sheet).toContain("<LegendList");
    expect(home).toContain("useThreadListNow(props.threads, props.visible)");
  });
});
