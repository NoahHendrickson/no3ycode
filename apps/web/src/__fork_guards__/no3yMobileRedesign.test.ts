// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/** Fork guard and web/mobile parity check — see `.fork/customizations.yaml#no3y-mobile-redesign`. */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { effectiveSnoozed, threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import {
  type EnvironmentId,
  RunId,
  ScheduledTaskId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import { resolveThreadListSection } from "@t3tools/client-runtime/state/thread-list";
import {
  hasUnseenCompletion,
  resolveThreadListStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { filterSidebarV2VisibleThreads } from "../custom/forkSidebarVisibleThreads";
import {
  isBotWorkOffSidebar as webIsBotWorkOffSidebar,
  listedBotKeys as webListedBotKeys,
} from "../custom/bots/botWorkRoster";
import { isScheduledRunOffSidebar as webIsScheduledRunOffSidebar } from "../custom/scheduledRunsOffSidebar";
import {
  resolveSidebarV2CardStatusKind as webResolveCardStatusKind,
  type SidebarV2CardStatusKind,
} from "../custom/sidebarV2CardStatus";
import { threadCardTitleRecedes as webThreadCardTitleRecedes } from "../custom/sidebarV2RowPolicy";
import {
  buildSidebarV2StatusSections as webBuildStatusSections,
  createSidebarV2CompletedHoldTracker as webCreateCompletedHoldTracker,
  groupSidebarV2StatusSections as webGroupStatusSections,
  SIDEBAR_V2_STATUS_SECTION_LABELS as WEB_STATUS_SECTION_LABELS,
  sidebarV2StatusBucketForKind as webStatusBucketForKind,
  splitSidebarV2DraftsSection as webSplitDraftsSection,
  type SidebarV2CompletedHoldTracker,
  type SidebarV2StatusBucket,
  type SidebarV2StatusHeaderKey,
  type SidebarV2StatusSection,
} from "../custom/sidebarV2StatusGrouping";
import { isChatThread as webIsChatThread, shellThreadKey } from "../custom/chatMode";
import { makeThreadFixture } from "../test-fixtures";
import type { Thread } from "../types";

interface MobileRosterModule {
  readonly filterForkRosterVisibleThreads: <T extends Thread>(
    threads: readonly T[],
    options?: {
      readonly delegatedUnderParent?: ReadonlySet<string>;
      readonly pinnedProjectWorkLists?: boolean;
    },
  ) => T[];
  readonly isScheduledRunOffSidebar: typeof webIsScheduledRunOffSidebar;
  readonly listedBotKeys: typeof webListedBotKeys;
  readonly isBotWorkOffSidebar: typeof webIsBotWorkOffSidebar;
}

interface MobileStatusGroupingModule {
  readonly SIDEBAR_V2_STATUS_BUCKET_ORDER: readonly SidebarV2StatusBucket[];
  readonly SIDEBAR_V2_STATUS_SECTION_LABELS: Record<SidebarV2StatusHeaderKey, string>;
  readonly resolveSidebarV2CardStatusKind: (input: {
    readonly status: ThreadListStatus;
    readonly isUnread: boolean;
    readonly isWoke: boolean;
    readonly hasPendingBackgroundTasks: boolean;
    readonly reviewDriver: string | null;
  }) => SidebarV2CardStatusKind | null;
  readonly sidebarV2StatusBucketForKind: typeof webStatusBucketForKind;
  readonly createSidebarV2CompletedHoldTracker: (holdMs?: number) => SidebarV2CompletedHoldTracker;
  readonly groupSidebarV2StatusSections: <TThread extends Thread>(input: {
    readonly threads: readonly TThread[];
    readonly bucketOf: (thread: TThread) => SidebarV2StatusBucket;
    readonly returnedAt?: ((thread: TThread) => number | undefined) | undefined;
  }) => SidebarV2StatusSection<TThread>[];
  readonly splitSidebarV2DraftsSection: typeof webSplitDraftsSection;
  readonly threadCardTitleRecedes: typeof webThreadCardTitleRecedes;
  readonly partitionForkStatusShelves: <TThread extends Thread>(input: {
    readonly threads: readonly TThread[];
    readonly now: string;
    readonly settlementEnvironmentIds?: ReadonlySet<EnvironmentId> | undefined;
    readonly snoozeEnvironmentIds?: ReadonlySet<EnvironmentId> | undefined;
    readonly queuedThreadKeys?: ReadonlySet<string> | undefined;
  }) => {
    readonly pinned: TThread[];
    readonly active: TThread[];
    readonly snoozed: TThread[];
    readonly settled: TThread[];
  };
}

// Dynamic path import keeps apps/web/tsconfig.json untouched while loading the real mobile TS files.
async function loadMobileModules(): Promise<{
  readonly roster: MobileRosterModule;
  readonly grouping: MobileStatusGroupingModule;
}> {
  const rosterPath = NodeURL.fileURLToPath(
    new URL("../../../mobile/fork/forkRosterVisibility.ts", import.meta.url),
  );
  const groupingPath = NodeURL.fileURLToPath(
    new URL("../../../mobile/fork/forkStatusGrouping.ts", import.meta.url),
  );
  const [roster, grouping] = (await Promise.all([
    import(/* @vite-ignore */ rosterPath),
    import(/* @vite-ignore */ groupingPath),
  ])) as [MobileRosterModule, MobileStatusGroupingModule];
  return { roster, grouping };
}

function readRepoFile(relativePath: string): string {
  return NodeFS.readFileSync(
    NodeURL.fileURLToPath(new URL(`../../../../${relativePath}`, import.meta.url)),
    "utf8",
  );
}

const NOW = "2026-11-22T12:00:00.000Z";

function threadFixture(id: string, overrides: Partial<Thread> = {}): Thread {
  return makeThreadFixture({
    id: ThreadId.make(id),
    createdAt: "2026-11-22T10:00:00.000Z",
    updatedAt: "2026-11-22T10:00:00.000Z",
    lastVisitedAt: "2026-11-22T10:05:00.000Z",
    ...overrides,
  });
}

function withSource(thread: Thread, patch: Partial<Thread["source"]>): Thread {
  return { ...thread, source: { ...thread.source, ...patch } };
}

function makeRuntime(
  status: NonNullable<Thread["runtime"]>["status"],
): NonNullable<Thread["runtime"]> {
  return {
    status,
    activeRunId: status === "running" ? RunId.make("run:active") : null,
    providerInstanceId: ProviderInstanceId.make("codex"),
    providerName: null,
    lastError: status === "failed" ? "boom" : null,
    updatedAt: NOW,
  };
}

describe("fork guard: no3y-mobile-redesign", () => {
  it("matches web roster visibility identically on automation runs, bot work, bots, subagents, and archived threads", async () => {
    const { roster } = await loadMobileModules();

    const regular = threadFixture("regular");
    const automationUnpinned = withSource(threadFixture("auto-unpinned"), {
      scheduledTaskId: ScheduledTaskId.make("sched-1"),
    });
    const automationPinned = withSource(threadFixture("auto-pinned", { pinnedAt: NOW }), {
      scheduledTaskId: ScheduledTaskId.make("sched-1"),
    });
    const liveBot = withSource(threadFixture("bot-live"), { tags: ["bot", "sprint"] });
    const botWorkUnpinned = withSource(threadFixture("bot-work-unpinned"), {
      tags: ["bot-work:bot-live"],
    });
    const botWorkPinned = withSource(threadFixture("bot-work-pinned", { pinnedAt: NOW }), {
      tags: ["bot-work:bot-live"],
    });
    const archivedBot = withSource(threadFixture("bot-archived", { archivedAt: NOW }), {
      tags: ["bot", "sprint"],
    });
    const orphanedBotWork = withSource(threadFixture("bot-work-orphan"), {
      tags: ["bot-work:bot-archived"],
    });
    // A thread tagged `bot` alone (a Petal from before) and its work list as ordinary threads.
    const botOnly = withSource(threadFixture("bot-only"), { tags: ["bot"] });
    const botOnlyWork = withSource(threadFixture("bot-only-work"), { tags: ["bot-work:bot-only"] });
    const subagent = threadFixture("subagent", {
      lineage: {
        parentThreadId: ThreadId.make("regular"),
        relationshipToParent: "subagent",
        rootThreadId: ThreadId.make("regular"),
      },
    });
    const delegatedChild = threadFixture("delegated");
    const archived = threadFixture("archived", { archivedAt: NOW });

    const fixtures = [
      regular,
      automationUnpinned,
      automationPinned,
      liveBot,
      botWorkUnpinned,
      botWorkPinned,
      archivedBot,
      orphanedBotWork,
      botOnly,
      botOnlyWork,
      subagent,
      delegatedChild,
      archived,
    ];
    const delegatedUnderParent = new Set([
      threadKey({ environmentId: delegatedChild.environmentId, threadId: delegatedChild.id }),
    ]);

    const webVisible = filterSidebarV2VisibleThreads(fixtures, null, delegatedUnderParent).map(
      (thread) => thread.id,
    );
    const mobileVisible = roster
      .filterForkRosterVisibleThreads(fixtures, { delegatedUnderParent })
      .map((thread) => thread.id);

    // The Threads tab is the Mac's Threads profile: a listed project's work is off it even pinned.
    expect(
      roster
        .filterForkRosterVisibleThreads(fixtures, {
          delegatedUnderParent,
          pinnedProjectWorkLists: false,
        })
        .map((thread) => thread.id),
    ).toEqual(
      filterSidebarV2VisibleThreads(fixtures, null, delegatedUnderParent, undefined, false).map(
        (thread) => thread.id,
      ),
    );

    expect(mobileVisible).toEqual(webVisible);
    expect(mobileVisible).toEqual([
      "regular",
      "auto-pinned",
      "bot-work-pinned",
      "bot-work-orphan",
      "bot-only",
      "bot-only-work",
    ]);

    const webBots = webListedBotKeys(fixtures);
    const mobileBots = roster.listedBotKeys(fixtures);
    expect([...mobileBots]).toEqual([...webBots]);

    for (const thread of fixtures) {
      expect(roster.isScheduledRunOffSidebar(thread)).toBe(webIsScheduledRunOffSidebar(thread));
      expect(roster.isBotWorkOffSidebar(thread, mobileBots)).toBe(
        webIsBotWorkOffSidebar(thread, webBots),
      );
    }
  });

  it("matches web status kinds, buckets, drafts split, Completed hold, and section grouping identically", async () => {
    const { grouping } = await loadMobileModules();

    expect(grouping.SIDEBAR_V2_STATUS_SECTION_LABELS).toEqual(WEB_STATUS_SECTION_LABELS);

    const baseStatuses: readonly ThreadListStatus[] = [
      "approval",
      "input",
      "request",
      "preparing",
      "working",
      "waiting",
      "failed",
      "limited",
      "ready",
    ];
    for (const status of baseStatuses) {
      for (const isUnread of [false, true]) {
        for (const isWoke of [false, true]) {
          for (const hasPendingBackgroundTasks of [false, true]) {
            for (const reviewDriver of [null, "codex"]) {
              const input = { status, isUnread, isWoke, hasPendingBackgroundTasks, reviewDriver };
              const webKind = webResolveCardStatusKind(input);
              const mobileKind = grouping.resolveSidebarV2CardStatusKind(input);
              expect(mobileKind).toBe(webKind);
              expect(grouping.sidebarV2StatusBucketForKind(mobileKind)).toBe(
                webStatusBucketForKind(webKind),
              );
            }
          }
        }
      }
    }

    const draft = threadFixture("draft", { createdAt: "2026-11-22T11:55:00.000Z" });
    const needsApproval = threadFixture("approval", {
      hasPendingApprovals: true,
      createdAt: "2026-11-22T11:40:00.000Z",
    });
    const failed = threadFixture("failed", {
      runtime: makeRuntime("failed"),
      createdAt: "2026-11-22T11:30:00.000Z",
    });
    const unreadDone = threadFixture("done", {
      lastVisitedAt: "2026-11-22T10:00:00.000Z",
      latestRun: {
        runId: RunId.make("r-done"),
        status: "completed",
        requestedAt: "2026-11-22T10:10:00.000Z",
        startedAt: "2026-11-22T10:11:00.000Z",
        completedAt: "2026-11-22T10:20:00.000Z",
        assistantMessageId: null,
      },
    });
    const woke = threadFixture("woke", {
      snoozedUntil: "2026-11-22T11:00:00.000Z",
      lastVisitedAt: "2026-11-22T10:30:00.000Z",
    });
    const working = threadFixture("working", {
      runtime: makeRuntime("running"),
      latestUserAuthoredMessageAt: "2026-11-22T11:50:00.000Z",
    });
    const idle = threadFixture("idle", { createdAt: "2026-11-22T09:00:00.000Z" });

    const activeThreads = [idle, working, woke, unreadDone, failed, needsApproval, draft];
    const draftKey = `${draft.environmentId}:${draft.id}`;
    const isDraft = (key: string) => key === draftKey;

    const webSections = webBuildStatusSections({
      threads: activeThreads,
      localLastVisitedAtById: {},
      now: NOW,
      openThreadKey: null,
      holds: webCreateCompletedHoldTracker(),
      isDraft,
    });

    const mobileBuckets = new Map<string, SidebarV2StatusBucket>();
    for (const thread of activeThreads) {
      const key = `${thread.environmentId}:${thread.id}`;
      const baseStatus = resolveThreadListStatus(thread);
      const kind = grouping.resolveSidebarV2CardStatusKind({
        status: baseStatus,
        isUnread: baseStatus === "ready" && hasUnseenCompletion(thread),
        isWoke: threadWokeAt(thread, { now: NOW }) !== null,
        hasPendingBackgroundTasks: thread.pendingBackgroundTasks.length > 0,
        reviewDriver: null,
      });
      mobileBuckets.set(key, grouping.sidebarV2StatusBucketForKind(kind));
    }
    const mobileEffective = grouping.createSidebarV2CompletedHoldTracker().apply({
      buckets: mobileBuckets,
      openThreadKey: null,
      nowMs: Date.parse(NOW),
    });
    const mobileSections = grouping.groupSidebarV2StatusSections({
      threads: activeThreads,
      bucketOf: (thread) => {
        const key = `${thread.environmentId}:${thread.id}`;
        return isDraft(key) ? "drafts" : (mobileEffective.get(key) ?? "idle");
      },
    });

    const summarize = (sections: readonly { status: string; threads: readonly Thread[] }[]) =>
      sections.map((section) => ({
        status: section.status,
        ids: section.threads.map((thread) => thread.id),
      }));

    expect(summarize(mobileSections)).toEqual(summarize(webSections));
    expect(summarize(mobileSections).map((section) => section.status)).toEqual([
      "drafts",
      "input",
      "done",
      "working",
      "idle",
    ]);

    const webSplit = webSplitDraftsSection(webSections);
    const mobileSplit = grouping.splitSidebarV2DraftsSection(mobileSections);
    expect(mobileSplit.draftsSection?.threads.map((thread) => thread.id)).toEqual(
      webSplit.draftsSection?.threads.map((thread) => thread.id),
    );
    expect(summarize(mobileSplit.listSections)).toEqual(summarize(webSplit.listSections));

    // Verify 5-minute Completed hold parity across ticks.
    const webHold = webCreateCompletedHoldTracker();
    const mobileHold = grouping.createSidebarV2CompletedHoldTracker();
    const t0 = Date.parse(NOW);
    const ticks: Array<{
      buckets: ReadonlyMap<string, SidebarV2StatusBucket>;
      openThreadKey: string | null;
      nowMs: number;
    }> = [
      { buckets: new Map([["t1", "working"]]), openThreadKey: null, nowMs: t0 },
      { buckets: new Map([["t1", "idle"]]), openThreadKey: "t1", nowMs: t0 + 60_000 },
      { buckets: new Map([["t1", "idle"]]), openThreadKey: null, nowMs: t0 + 4 * 60_000 },
      { buckets: new Map([["t1", "idle"]]), openThreadKey: null, nowMs: t0 + 10 * 60_000 },
    ];
    for (const tick of ticks) {
      expect([...mobileHold.apply(tick)]).toEqual([...webHold.apply(tick)]);
    }

    // Verify title recession policy parity.
    for (const statusSection of [undefined, ...grouping.SIDEBAR_V2_STATUS_BUCKET_ORDER] as const) {
      for (const isDone of [false, true]) {
        for (const isIdle of [false, true]) {
          for (const isActive of [false, true]) {
            for (const isSelected of [false, true]) {
              const args = { isDone, isIdle, isActive, isSelected, statusSection };
              expect(grouping.threadCardTitleRecedes(args)).toBe(webThreadCardTitleRecedes(args));
            }
          }
        }
      }
    }

    const directWeb = webGroupStatusSections({
      threads: activeThreads,
      bucketOf: (thread) =>
        isDraft(`${thread.environmentId}:${thread.id}`)
          ? "drafts"
          : (mobileEffective.get(`${thread.environmentId}:${thread.id}`) ?? "idle"),
    });
    expect(summarize(mobileSections)).toEqual(summarize(directWeb));
  });

  it("matches web pinned, snoozed, settled, and active shelf precedence identically", async () => {
    const { grouping } = await loadMobileModules();

    const active = threadFixture("active");
    const pinned = threadFixture("pinned", { pinnedAt: NOW });
    const snoozed = threadFixture("snoozed", { snoozedUntil: "2026-11-22T18:00:00.000Z" });
    const pinnedAndSnoozed = threadFixture("pinned-snoozed", {
      pinnedAt: NOW,
      snoozedUntil: "2026-11-22T18:00:00.000Z",
    });
    const settled = threadFixture("settled", {
      settledOverride: "settled",
      settledAt: "2026-11-22T09:00:00.000Z",
    });
    const pinnedAndSettled = threadFixture("pinned-settled", {
      pinnedAt: NOW,
      settledOverride: "settled",
      settledAt: "2026-11-22T09:00:00.000Z",
    });
    const snoozedAndSettled = threadFixture("snoozed-settled", {
      snoozedUntil: "2026-11-22T18:00:00.000Z",
      settledOverride: "settled",
      settledAt: "2026-11-22T09:00:00.000Z",
    });

    const fixtures = [
      active,
      pinned,
      snoozed,
      pinnedAndSnoozed,
      settled,
      pinnedAndSettled,
      snoozedAndSettled,
    ];

    const mobilePartition = grouping.partitionForkStatusShelves({ threads: fixtures, now: NOW });
    const webPartition = {
      pinned: [] as ThreadId[],
      active: [] as ThreadId[],
      snoozed: [] as ThreadId[],
      settled: [] as ThreadId[],
    };
    for (const thread of fixtures) {
      const section = resolveThreadListSection({
        snoozed: effectiveSnoozed(thread, { now: NOW }),
        settled: thread.settledOverride === "settled",
        pinned: thread.pinnedAt != null,
      });
      if (section === "snoozed") webPartition.snoozed.push(thread.id);
      else if (section === "settled") webPartition.settled.push(thread.id);
      else if (section === "pinned") webPartition.pinned.push(thread.id);
      else webPartition.active.push(thread.id);
    }

    expect({
      pinned: mobilePartition.pinned.map((thread) => thread.id),
      active: mobilePartition.active.map((thread) => thread.id),
      snoozed: mobilePartition.snoozed.map((thread) => thread.id),
      settled: mobilePartition.settled.map((thread) => thread.id),
    }).toEqual(webPartition);
  });

  it("files a thread under Chat exactly as web does", async () => {
    const chatRulePath = NodeURL.fileURLToPath(
      new URL("../../../mobile/fork/no3yChatRule.ts", import.meta.url),
    );
    const mobile = (await import(/* @vite-ignore */ chatRulePath)) as {
      readonly isNo3yChatThread: (thread: Thread, sentChatKeys?: ReadonlySet<string>) => boolean;
    };
    const tagged = withSource(threadFixture("tagged"), { tags: ["chat"] });
    const otherTag = withSource(threadFixture("other"), { tags: ["bot"] });
    const sent = threadFixture("sent");
    const plain = threadFixture("plain");
    const sentKeys = new Set([shellThreadKey(sent)]);
    for (const thread of [tagged, otherTag, sent, plain]) {
      expect(mobile.isNo3yChatThread(thread, sentKeys)).toBe(webIsChatThread(thread, sentKeys));
      expect(mobile.isNo3yChatThread(thread)).toBe(webIsChatThread(thread, new Set()));
    }
    expect(mobile.isNo3yChatThread(sent, sentKeys)).toBe(true);
    expect(mobile.isNo3yChatThread(plain, sentKeys)).toBe(false);
    // A phone chat is tagged `chat` once the server lists it, as the Mac tags its own.
    expect(readRepoFile("apps/mobile/fork/No3yChatTab.tsx")).toContain("tagNo3yChat(");
    expect(readRepoFile("apps/mobile/fork/no3yChatTagging.ts")).toContain(
      "input: { threadId, tag: NO3Y_CHAT_THREAD_TAG, tagged: true }",
    );
  });

  it("mounts the dock, Threads header, thread composer card, and model sheet in mobile seams", () => {
    const stack = readRepoFile("apps/mobile/src/Stack.tsx");
    const nativeTabs = readRepoFile(
      "apps/mobile/src/features/layout/workspace/WorkspaceNativeTabs.ios.tsx",
    );
    const toolbar = readRepoFile("apps/mobile/src/features/layout/workspace/WorkspaceToolbar.tsx");
    const homeScreen = readRepoFile("apps/mobile/src/features/home/HomeScreen.tsx");
    const mobileGrouping = readRepoFile("apps/mobile/fork/mobileStatusGrouping.ts");
    const filters = readRepoFile("apps/mobile/src/features/home/ThreadListFilters.tsx");
    const dock = readRepoFile("apps/mobile/fork/No3yBottomNav.tsx");
    const mobilePackage = JSON.parse(readRepoFile("apps/mobile/package.json")) as {
      readonly dependencies: Record<string, string>;
    };
    const webPackage = JSON.parse(readRepoFile("apps/web/package.json")) as {
      readonly dependencies: Record<string, string>;
    };
    const threadDetail = readRepoFile("apps/mobile/src/features/threads/ThreadDetailScreen.tsx");
    const threadRoute = readRepoFile("apps/mobile/src/features/threads/ThreadRouteScreen.tsx");
    const threadHeader = readRepoFile("apps/mobile/src/features/threads/ThreadHeader.tsx");
    const threadComposer = readRepoFile("apps/mobile/src/features/threads/ThreadComposer.tsx");
    const threadSettings = readRepoFile("apps/mobile/src/features/threads/ThreadSettingsSheet.tsx");
    const screenHeader = readRepoFile("apps/mobile/fork/No3yScreenHeader.tsx");
    const globalCss = readRepoFile("apps/mobile/global.css");
    const fontFamilies = readRepoFile("apps/mobile/src/lib/fontFamilies.ts");
    const appearance = readRepoFile(
      "apps/mobile/src/features/settings/appearance/AppearancePreferencesProvider.tsx",
    );
    const statusMark = readRepoFile("apps/mobile/fork/No3yStatusMark.tsx");
    const composerStyle = readRepoFile("apps/mobile/fork/No3yComposerStyle.tsx");
    const listView = readRepoFile("apps/mobile/fork/No3yThreadsListView.tsx");
    const modelPicker = readRepoFile("apps/mobile/fork/No3yModelPicker.tsx");

    expect(stack).toContain(
      'import { No3yBottomNavHost, No3yDockPage } from "../fork/No3yBottomNav";',
    );
    expect(stack).toContain("<No3yBottomNavHost state={props.state} />");
    // Chat's old link opens its Home tab.
    expect(stack).toContain("screen: No3yChatLinkScreen,");
    expect(nativeTabs).toContain("!compactTabs &&");
    expect(toolbar).toContain(
      '!(no3yBottomNav && !workspace.settingsOpen && selectedTab === "threads")',
    );
    // Four dock items, only the selected one filled: Projects has its own (owner, 2026-12-24). Settings is in the
    // headers, and Automations in Settings.
    expect(dock).toContain('{ id: "projects", label: "Projects", icon: Folder01Icon }');
    expect(dock).not.toContain('{ id: "automations"');
    expect(dock).not.toContain('{ id: "settings"');
    expect(dock).toContain("filled={props.active}");
    expect(screenHeader).toContain('accessibilityLabel="Settings"');
    expect(toolbar).toContain('headerShown: selectedTab !== "threads"');
    expect(homeScreen).toContain("<No3yThreadsListView");
    // The dock draws the same Hugeicons release the Mac fork does.
    expect(mobilePackage.dependencies["@hugeicons/core-free-icons"]).toBe(
      webPackage.dependencies["@hugeicons/core-free-icons"],
    );
    expect(mobileGrouping).toContain('from "./forkRosterVisibility"');
    expect(mobileGrouping).toContain('from "./forkStatusGrouping"');
    expect(mobileGrouping).toContain("partitionForkStatusShelves(");
    // The filter and sort menus grow out of their buttons on iOS 26 (SwiftUI Menu).
    expect(readRepoFile("apps/mobile/fork/No3yThreadsFilterBar.tsx")).toContain(
      "<No3yGlassMenuButton",
    );
    expect(readRepoFile("apps/mobile/fork/No3yGlassMenuButton.tsx")).toContain("<SwiftUIMenu");
    // Icon buttons side by side share one glass pill (owner, 2026-12-27).
    for (const name of [
      "No3yThreadsFilterBar",
      "No3yScreenHeader",
      "No3yAutomationsScreen",
      "No3yHostThreadsSheet",
    ]) {
      expect(readRepoFile(`apps/mobile/fork/${name}.tsx`)).toContain("<No3yButtonGroup>");
    }
    // no3y-thread-grouping: the sort menu also picks the grouping, kept in device preferences.
    expect(readRepoFile("apps/mobile/fork/No3yThreadsFilterBar.tsx")).toContain(
      'title: "Group by"',
    );
    expect(readRepoFile("apps/mobile/fork/No3yThreadsListView.tsx")).toContain(
      "<No3yThreadGroupHeader",
    );
    // Its folder headers draw the Mac's folder tiles, from the same shared rules.
    expect(readRepoFile("apps/mobile/fork/No3yThreadGroupHeader.tsx")).toContain(
      "<No3ySprintTileMark tile={drawn.tile}",
    );
    expect(readRepoFile("apps/mobile/fork/no3yFolderTile.ts")).toContain("createFolderTileAtom({");
    expect(readRepoFile("apps/mobile/src/persistence/mobile-preferences.ts")).toContain(
      "preferences.no3yThreadGrouping = parsed.no3yThreadGrouping;",
    );
    // Threads search, filter and sort live in fork/No3yThreadsFilterBar.tsx; upstream stays as is.
    expect(filters).not.toContain("fork:begin");
    // Sent threads, project chat and drafts all reserve the dock in the measured composer.
    expect(stack).toContain("<No3yDockPage route={props.route}>");
    expect(dock).not.toContain("shouldShowNo3yBottomNav");
    const dockHost = dock.slice(
      dock.indexOf("function No3yBottomNavHost("),
      dock.indexOf("function No3yBottomNavContent("),
    );
    expect(dockHost).toContain("<No3yBottomNavContent");
    expect(dockHost).not.toMatch(/keyboard|covered/i);
    expect(dock).toMatch(/<Animated\.View\s+[^>]*style=\{\[[^\]]*\bkeyboardStyle\b/);
    expect(threadDetail).toContain("useNo3yQuestionClearance(");
    expect(threadDetail).toContain("no3yDraftContentBottomInset(");
    expect(threadRoute).toContain("<No3yThreadTitleStyle />");
    // The ring follows the composer's model and shows the limit that will interrupt first.
    expect(threadRoute).toContain(
      "providerInstanceId: (selectedThreadWithDraftSettings ?? selectedThread)",
    );
    expect(screenHeader).toContain("no3yRingUsageWindow(driver, account.limits.windows)");
    // One usage button opening the half-height usage sheet, and a ⋯ menu holding the rest.
    expect(threadHeader).toContain("useNo3yThreadBar(");
    expect(screenHeader).toContain('icon: "ellipsis"');
    // No native bar in a thread: back, title and usage + ⋯ float as glass bubbles over a top fade,
    // and the transcript's top inset is the floating row's.
    expect(threadHeader).toContain("const bar = no3yBar ?");
    expect(threadHeader).toContain("<No3yThreadHeader");
    expect(threadHeader).toContain("items: titleMenu");
    expect(screenHeader).toContain("<NativeStackScreenOptions options={{ headerShown: false }} />");
    expect(screenHeader).toContain("<HeaderHeightContext value={props.draft ? 0 : inset}>");
    expect(threadRoute).toContain("<No3yThreadBarInset draft=");
    expect(screenHeader).toContain('StackActions.push("No3yUsage", driver === undefined');
    expect(readRepoFile("apps/mobile/fork/No3yUsageSheet.tsx")).not.toContain("peekRing");
    expect(stack).toContain("No3yUsage: createNativeStackScreen({");
    // The native sheet owns the half sheets' surface and shape on iOS 26 (one concentric corner).
    expect(stack).toContain(
      'options: no3ySheetOptions(sheetRoute({ detent: 0.5, maxDetent: 0.5, header: "none" })),',
    );
    expect(readRepoFile("apps/mobile/fork/No3yUsageSheet.tsx")).toContain(
      "backgroundColor: no3ySheetBackground(palette.stageBackground)",
    );
    // The usage sheet is the Mac drawer's compact rows in a half sheet that scrolls, refreshed
    // on open, with explicit checking / offline / empty states.
    expect(stack).not.toContain('sheetAllowedDetents: "fitToContents",');
    expect(readRepoFile("apps/mobile/fork/No3yUsageSheet.tsx")).toContain("no3yUsageSheetState({");
    expect(screenHeader).toContain(
      "limitsAutoRefreshSetAtom(environmentIdsKey([usage.environmentId]))",
    );
    const usageSheet = readRepoFile("apps/mobile/fork/No3yUsageSheet.tsx");
    expect(usageSheet).toContain("compactTrayWindows(pool)");
    expect(usageSheet).toContain('const CALM_GREEN = "#38a169";');
    // The glass belongs to the card. The attachment menu and model row draw directly on it.
    expect(composerStyle).not.toContain("<No3yGlassLayer");
    expect(composerStyle).not.toContain("<No3yGlassMenuButton");
    expect(composerStyle).not.toContain("<No3yAccessIcon");
    const modelControl = readRepoFile("apps/mobile/src/components/ComposerModelControl.tsx");
    expect(modelControl).toContain("<No3yComposerModelButton");
    expect(modelControl).toContain("descriptors.filter(isReasoningSelect)");
    // Upstream moved the composer surface into its own module.
    expect(readRepoFile("apps/mobile/src/components/ComposerSurface.tsx")).toContain(
      "<No3yGlassLayer radius={targetBorderRadius} />",
    );
    expect(threadComposer).toContain("<No3yBottomScrim");
    expect(threadComposer).toContain(
      "style={no3yCard ? { paddingHorizontal: NO3Y_CARD_INSET } : undefined}",
    );
    expect(statusMark).toContain("<No3yBeadRing");
    // Card-size status marks are 20pt, scaled whole from their 16pt drawing.
    expect(statusMark).toContain("const size = props.size ?? NO3Y_STATUS_MARK_SIZE;");
    expect(readRepoFile("apps/mobile/fork/flatGlassTheme.ts")).toContain(
      "export const NO3Y_STATUS_MARK_SIZE = 20;",
    );
    // Pull requests from the Threads header, bots above the sections, access on New agent.
    expect(screenHeader).toContain('selectTab("pullRequests")');
    // The dock's destinations are Home tabs: a switch changes Home's tab state, never the stack,
    // so it is instant, and each tab stays mounted with its scroll, search and draft.
    const homeTabs = readRepoFile("apps/mobile/fork/no3yHomeTabs.ts");
    const homePanes = readRepoFile("apps/mobile/fork/No3yHomePanes.tsx");
    expect(dock).toContain('newAgent: show("newAgent"),');
    expect(dock).toContain("showNo3yHomeTab(navigation, tab);");
    expect(dock).not.toContain("CommonActions.reset");
    expect(homeTabs).toContain("if (!needsHome) return true;");
    expect(homePanes).toContain("<WorkspaceTabPanes tabs={NO3Y_HOME_TABS}");
    expect(homePanes).toContain("<No3yProjectsTab />");
    expect(homePanes).toContain("<No3yChatTab />");
    expect(
      readRepoFile("apps/mobile/src/features/layout/workspace/WorkspaceRootScreen.tsx"),
    ).toContain("<No3yHomePanes threads={<HomeRouteScreen />} insets={insets} />");
    // Every New agent entry and the picker over New agent use the tab.
    expect(readRepoFile("apps/mobile/src/features/layout/AdaptiveWorkspaceLayout.tsx")).toContain(
      'if (showNo3yHomeTab(navigation, "newAgent")) return;',
    );
    expect(readRepoFile("apps/mobile/src/features/threads/NewTaskRouteScreen.tsx")).toContain(
      "isNo3yHomeDraftPickerBase(threadRoute, readNo3yHomeTabs())",
    );
    // A sheet never hides the dock: it reads the routes beneath formSheets.
    expect(dock).toContain("no3yDockRoutes(");
    expect(stack).toContain("registerPresentedRoutes(");
    // Never fade an ancestor of glass: a UIGlassEffect installed mid-fade never renders.
    expect(readRepoFile("apps/mobile/fork/No3yStatusPill.tsx")).not.toContain("NO3Y_FADE_IN");
    expect(readRepoFile("apps/mobile/fork/No3yBottomNav.tsx")).toContain("NO3Y_GLASS_RISE_IN");
    // Petals were removed (owner, 2026-11-29): no grid above the sections.
    expect(listView).not.toContain("No3yBotsGrid");
    expect(readRepoFile("apps/mobile/fork/No3yThreadRow.tsx")).not.toContain(
      'statusKind === "limited" ? palette.statusAttention : palette.statusFailed',
    );
    // The model sheet still shows and changes access for threads and New agent drafts.
    expect(modelPicker).toContain("<No3yAccessRow");
    // Composer controls are a step smaller than the 44pt controls elsewhere; the shields all fill.
    expect(composerStyle).toContain("width: NO3Y_COMPOSER_CONTROL_SIZE,");
    expect(threadComposer).toContain(
      "const NO3Y_CARD_CONTROLS_CLEARANCE = 44 / 2 + NO3Y_COMPOSER_CONTROL_SIZE / 2 + NO3Y_CARD_INSET;",
    );
    const access = readRepoFile("apps/mobile/fork/No3yAccess.tsx");
    expect(access).toContain('"approval-required": { icon: SquareLock02Icon, filled: true },');
    expect(access).toContain('"full-access": { icon: ShieldOffIcon, filled: false },');
    expect(modelPicker).toContain("<No3yAccessPage");
    expect(modelPicker).toContain("session.onUpdateRuntimeMode(mode)");
    expect(access).toContain("choice.disabledReason ?? m(choice.description)");
    expect(access).toContain("disabled={disabled}");
    expect(modelPicker).toContain('descriptor.id === "serviceTier"');
    expect(modelPicker).toContain("session.applyOptionChange(tier.id, value)");
    expect(threadComposer).toContain("runtimeMode: props.selectedThread.runtimeMode");
    // The model button opens the half-sheet model picker on iPhone.
    expect(threadSettings).toContain(
      "<No3yModelPickerHost modelOnly={props.modelOnly === true} onClose={props.onClose} />",
    );
    expect(stack).toContain('sheetRoute({ detent: 0.5, maxDetent: 0.5, header: "none" })');
    // The pills above the composer replace the floating control on the no3y layout; status and
    // background work open its sheet, two or more kinds of background work share one pill.
    const statusPill = readRepoFile("apps/mobile/fork/No3yStatusPill.tsx");
    expect(threadDetail).toContain("<No3yStatusPillSwap");
    // The composer rides the keyboard only for its own editor; a header search leaves it at rest.
    expect(threadDetail).toContain(
      "!no3yComposerFollowsKeyboard({ no3yLayout: no3yBottomNav, owner: no3yKeyboardOwner })",
    );
    expect(screenHeader).toContain("onFocus={onSearchFocus}");
    // The Mac's "Resume with less context": a header-style glass pill with Compact (sends
    // /compact now) and Keep full history; a send in the no3y layout never compacts first.
    expect(threadDetail).toContain("tokens={props.compactBeforeSend?.tokens ?? null}");
    expect(readRepoFile("apps/mobile/src/state/use-thread-composer-state.ts")).toContain(
      "!readNo3yHomeTabs().enabled &&",
    );
    expect(readRepoFile("apps/mobile/fork/No3yCompactBanner.tsx")).toContain(
      "text: NO3Y_COMPACT_COMMAND,",
    );
    expect(threadDetail).toContain("enabled={no3yBottomNav}");
    expect(stack).toContain("No3yThreadStatus: createNativeStackScreen({");
    expect(statusPill).toContain('StackActions.push("No3yThreadStatus", { threadKey })');
    expect(statusPill).toContain("{pills.map(renderPill)}");
    expect(statusPill).toContain("const spec = pillSpec(segment, targets);");
    // The screen resolves the pull request once; the pill draws it and the feed keeps clear of it.
    expect(threadDetail).toContain(
      "useThreadPr(no3yPullRequestThread(props.selectedThread, no3yBottomNav))",
    );
    expect(threadDetail).toContain("pullRequest={no3yPullRequest}");
    expect(statusPill).toContain(
      "<No3yGlassLayer control radius={PILL_RADIUS} tint={props.tint} />",
    );
    // The owner's Liquid Glass control edge, on card buttons and on the approval card's Buttons.
    expect(readRepoFile("apps/mobile/fork/No3yPillButton.tsx")).toContain("...no3yControlFinish(");
    expect(readRepoFile("apps/mobile/src/components/ui/Button.tsx")).toContain(
      "no3yControlFinish(no3yPalette",
    );
    expect(readRepoFile("apps/mobile/src/features/threads/PendingApprovalCard.tsx")).toContain(
      "no3yPalette={props.no3yPalette}",
    );
    // The user's bubble is a translucent wash on the no3y layout.
    expect(readRepoFile("apps/mobile/src/features/threads/ThreadFeed.tsx")).toContain(
      "flatGlassPalette(themeAppearance).userBubble",
    );
    // A live turn ends in one status line: the live fold drops, a running tool stays a row with
    // Thinking below it, and the live row moves last and draws as the status line.
    const feed = readRepoFile("apps/mobile/src/features/threads/ThreadFeed.tsx");
    for (const helper of ["no3yLiveRowLast(presentation)", "no3yLivePresentation("]) {
      expect(feed).toContain(helper);
    }
    expect(feed).toContain("<No3yLiveStatusLine");
    expect(threadRoute).toMatch(
      /no3yRetryStatus=\{[^}]*connectionAwaitingApproval[^}]*delayedConnectionLabel/u,
    );
    expect(threadDetail).toMatch(/const feedProps = \{(?:(?!\n  \})[\s\S])*?\bliveUnavailable,/u);
    expect(feed).toMatch(/no3yLivePresentation\([^)]*liveUnavailable:/u);
    // Where upstream says Thinking (the thinking row and live reasoning), the line shows a word.
    expect(feed.split("forkThinkingWord(no3yLiveWordSeed(entry))")).toHaveLength(3);
    // Automations: the fork screen, runs pushed over it so back returns there, grouped-card washed.
    const scheduled = readRepoFile(
      "apps/mobile/src/features/settings/SettingsScheduledTasksRouteScreen.tsx",
    );
    const automations = readRepoFile("apps/mobile/fork/No3yAutomationsScreen.tsx");
    expect(scheduled).toContain("<No3yAutomationsScreen");
    expect(scheduled).toContain("onBack={() => navigation.goBack()}");
    expect(automations).toContain(
      'navigation.dispatch(StackActions.push("Thread", detail.params));',
    );
    // Automations | Runs: automations as tiles with the fork Switch, runs as a compact table.
    expect(automations).toContain("<TabSwitch tab={tab}");
    expect(automations).toContain("<AutomationTile");
    expect(automations).toContain('const SWITCH_ON = "#00bc7d";');
    expect(automations).toContain("<RunRow");
    // PR marks by state, as the Mac: merged is violet git-merge, closed red, draft muted.
    expect(automations).toContain("<No3yPullRequestMark");
    expect(readRepoFile("apps/mobile/fork/No3yThreadRow.tsx")).toContain("<No3yPullRequestMark");
    // Menus that morph out of their glass buttons on iOS 26, the icon centred by its own size.
    expect(readRepoFile("apps/mobile/fork/No3yGlassMenuButton.tsx")).toContain(
      "<RNHostView matchContents>",
    );
    expect(screenHeader).toContain("icon={MoreHorizontalIcon}");
    expect(screenHeader).toContain("<No3yGlassMenuButton");
    expect(automations).toContain("<No3yGlassMenuButton");
    const sheetControls = readRepoFile("apps/mobile/fork/No3yModelSheetControls.tsx");
    expect(sheetControls).toContain("actions={optionActions}");
    expect(sheetControls).toContain("<SegmentedControl");
    expect(modelPicker).toContain("session.selectRail(");
    expect(threadSettings).toContain("ProviderInstanceId.make(rail)");
    expect(readRepoFile("apps/mobile/src/features/threads/ComposerAttachmentButton.tsx")).toContain(
      "<No3yComposerRoundButton",
    );
    expect(readRepoFile("apps/mobile/fork/No3yPullRequestMark.tsx")).toContain(
      "merged: GitMergeIcon,",
    );
    expect(readRepoFile("apps/mobile/fork/no3yPageColor.ts")).toContain(
      '"--color-grouped-card": NO3Y_CARD_COLOR,',
    );
    // Transcript subagents draw as rows of one grouped card with the Threads list's status marks.
    const subagentCards = readRepoFile("apps/mobile/fork/No3ySubagentCards.tsx");
    expect(feed).toContain("<No3ySubagentCardsSwap");
    expect(subagentCards).toContain(
      "<No3yStatusMark kind={props.mark} palette={props.palette} size={14} />",
    );
    expect(subagentCards).toContain("<No3yProviderMark");
    expect(readRepoFile("apps/mobile/fork/No3yProviderMark.tsx")).toContain(
      "width: size - 1, height: size - 1, margin: 0.5",
    );
    expect(subagentCards).not.toContain("sky");
    // No latest-activity line on the card.
    expect(subagentCards).not.toContain("no3ySubagentActivity");
    expect(subagentCards).toContain("borderRadius: 18,");
    // A batch is one card whose rows are split by hairlines, not a card per agent.
    expect(subagentCards).toContain("borderTopColor: palette.hairline,");
    // The Agents sheet draws the same card, with a quiet round stop button, not the red tile.
    const agentsSheet = readRepoFile("apps/mobile/src/features/threads/ThreadAgentsSheet.tsx");
    const agentsSheetRow = readRepoFile("apps/mobile/fork/No3yAgentsSheetRow.tsx");
    expect(agentsSheet).toContain("<No3yAgentsSheetRowSwap");
    expect(agentsSheetRow).toContain("<No3ySubagentTile");
    expect(agentsSheetRow).toContain("<StopGlyphButton");
    expect(agentsSheetRow).not.toContain('variant="danger"');
    // Chat: Threads' header shape, thread cards, and New agent's draft composer for a No-project
    // chat, kept with its Home tab and served by the new-task flow while the tab shows.
    const chat = readRepoFile("apps/mobile/fork/No3yChatTab.tsx");
    const draftScreen = readRepoFile("apps/mobile/src/features/threads/NewTaskDraftScreen.tsx");
    expect(chat).toContain("<NewTaskDraftRouteScreen");
    expect(chat).toContain("<No3yChatHeader");
    expect(chat).toContain("<No3yThreadRow");
    expect(chat).toContain("<No3yHomeDraftGate");
    expect(stack).toContain("resolveNo3yHomeDraftFlow(props.state.routes, no3yHomeTabs)");
    expect(stack).toContain("active={no3yHomeDraft?.active ?? draftRouteOnTop}");
    expect(readRepoFile("apps/mobile/src/features/threads/new-task-flow-state.ts")).toContain(
      "...liveNo3yHomeDraftFlowKeys(readNo3yHomeTabs()),",
    );
    expect(draftScreen).toContain("content: no3ySurface?.content ?? heroViewport,");
    expect(draftScreen).toContain("no3ySurface.onSubmitted(");
    // New agent: its header with Search, project tiles in place of the hero, and glass worktree,
    // branch and machine pills above the composer in place of the context controls.
    const newAgent = readRepoFile("apps/mobile/fork/No3yNewAgent.tsx");
    expect(readRepoFile("apps/mobile/fork/No3yDraftSurface.tsx")).toContain(
      "return tab ?? (enabled ? NO3Y_NEW_AGENT_SURFACE : null);",
    );
    expect(draftScreen).toContain("no3ySurface.controls");
    // A Home tab never pushes the project picker on its own (it trapped the user under Home).
    // New agent starts with no project; send waits for a pick, which is never a pushed picker.
    expect(draftScreen).toContain(
      "if (no3yPicksInPlace && no3yInPlaceSkipsPicker(selection.kind)) return;",
    );
    expect(draftScreen).toContain("no3yPickBlockReason ??");
    expect(newAgent).toContain("picksProjectInPlace: true,");
    expect(newAgent).not.toContain("NewTaskProject");
    expect(newAgent).toContain("rankNo3yProjectTiles({");
    // Projects as one column of glass rows: favicon and name only, collapsing into a top
    // dropdown with "What should we do?" below once picked.
    expect(newAgent).toContain("<No3yGlassLayer radius={ROW_HEIGHT / 2}");
    expect(newAgent).toContain("useNo3yProjectPickerMorph({");
    expect(newAgent).toContain("What should we do?");
    // The list runs to the screen bottom and pads its end: its frame never follows the keyboard.
    expect(newAgent).toContain(
      'style={{ position: "absolute", top: props.topInset, bottom: 0, left: 0, right: 0 }}',
    );
    expect(newAgent).not.toContain("no3yProjectTileStatus");
    expect(newAgent).toContain("controls: <DraftPills requirePick />,");
    expect(newAgent).toContain("header: <NewAgentHeader />,");
    // iOS draws the system font everywhere; Android keeps DM Sans.
    expect(globalCss).toContain('--font-sans: "System";');
    expect(fontFamilies).toContain(
      'const SYSTEM_FAMILY = Platform.OS === "ios" ? "System" : "sans-serif";',
    );
    expect(fontFamilies).toContain(
      'export const DEFAULT_MOBILE_FONT_ID: MobileFontId = Platform.OS === "ios" ? "system" : "dm-sans";',
    );
    expect(mobilePackage.dependencies["@expo-google-fonts/geist"]).toBeUndefined();
    // One page colour across the iOS screens, in both CSS and JS theme variables.
    expect(appearance).toContain("withNo3yPageColor(variables, appearance, Platform.OS)");
    expect(appearance).toContain("Uniwind.updateCSSVariables(themeName, no3yDarkPageVariables())");
  });
});
