/**
 * Unit tests for mobile status grouping, roster visibility, search/filter/sort,
 * long-press peek selectors, and bottom-nav route state.
 */
import { createSidebarV2CompletedHoldTracker } from "./forkStatusGrouping";
import type { HomeProjectScope } from "@t3tools/client-runtime/state/home-project-scopes";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  EnvironmentId,
  MessageId,
  ProjectId,
  RunId,
  ScheduledTaskId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import type { PendingNewTask } from "../src/state/use-pending-new-tasks";
import { makeThreadShellFixture } from "../src/test-fixtures";
import {
  buildNo3yStatusGroupedList,
  resolveNo3yThreadCardStatusKind,
  listNo3yAutomationRunThreads,
  resolveActiveNo3yNavItem,
  selectNo3yNavPeekItems,
} from "./mobileStatusGrouping";

const ENV_ID = EnvironmentId.make("env-1");
const PROJECT_A = ProjectId.make("project-a");
const PROJECT_SCRATCH = ProjectId.make("project-scratch");
const NOW = "2026-11-22T12:00:00.000Z";

function makeThread(
  id: string,
  overrides: Partial<EnvironmentThreadShell> = {},
): EnvironmentThreadShell {
  return makeThreadShellFixture({
    environmentId: ENV_ID,
    id: ThreadId.make(id),
    projectId: PROJECT_A,
    title: `Thread ${id}`,
    createdAt: "2026-11-22T10:00:00.000Z",
    updatedAt: "2026-11-22T10:00:00.000Z",
    lastVisitedAt: "2026-11-22T10:05:00.000Z",
    latestUserMessageAt: "2026-11-22T10:00:00.000Z",
    latestUserAuthoredMessageAt: "2026-11-22T10:00:00.000Z",
    ...overrides,
  });
}

function withSourcePatch(
  thread: EnvironmentThreadShell,
  patch: Record<string, unknown>,
): EnvironmentThreadShell {
  return {
    ...thread,
    source: { ...thread.source, ...patch } as EnvironmentThreadShell["source"],
  };
}

function makeDraft(key: string, title: string): PendingNewTask {
  return {
    kind: "draft",
    key,
    draftKey: `new-task:${key}`,
    draftId: key,
    environmentId: ENV_ID,
    projectId: PROJECT_A,
    title,
    createdAt: "2026-11-22T11:50:00.000Z",
    branch: null,
    worktreePath: null,
  } as unknown as PendingNewTask;
}

describe("buildNo3yStatusGroupedList", () => {
  it("finds threads by their project's name when searching, as upstream's list does", () => {
    const inProject = makeThread("in-project", { title: "Fix the build" });
    const elsewhere = makeThread("elsewhere", {
      title: "Unrelated",
      projectId: PROJECT_SCRATCH,
    });
    const { items } = buildNo3yStatusGroupedList({
      threads: [inProject, elsewhere],
      pendingTasks: [],
      environmentId: null,
      projectRefs: null,
      searchQuery: "atlas",
      projectTitleByKey: new Map([[`${ENV_ID}:${PROJECT_A}`, "Atlas"]]),
      statusFilter: "all",
      sortOrder: "status",
      grouping: { by: "status" },
      collapsedSections: new Set(),
      snoozedShelfExpanded: false,
      settledShelfExpanded: false,
      settledLimit: 10,
      now: NOW,
      openThreadKey: null,
      holds: createSidebarV2CompletedHoldTracker(),
    });
    expect(items.flatMap((item) => (item.type === "no3y-thread" ? [item.key] : []))).toEqual([
      `no3y-thread:${ENV_ID}:in-project`,
    ]);
  });

  it("orders Drafts above Pinned, then Needs input, Completed, Working, Idle, Snoozed, Settled", () => {
    const pinned = makeThread("pinned", { pinnedAt: "2026-11-22T11:00:00.000Z" });
    const needsInput = makeThread("input", { hasPendingApprovals: true });
    const completed = makeThread("done", {
      lastVisitedAt: "2026-11-22T10:00:00.000Z",
      latestRun: {
        runId: RunId.make("r1"),
        status: "completed",
        requestedAt: "2026-11-22T10:00:00.000Z",
        startedAt: "2026-11-22T10:01:00.000Z",
        completedAt: "2026-11-22T10:10:00.000Z",
        assistantMessageId: null,
      },
    });
    const working = makeThread("working", {
      runtime: {
        status: "running",
        activeRunId: RunId.make("r2"),
        providerInstanceId: ProviderInstanceId.make("codex"),
        providerName: null,
        lastError: null,
        updatedAt: NOW,
      },
    });
    const idle = makeThread("idle");
    const snoozed = makeThread("snoozed", { snoozedUntil: "2026-11-22T18:00:00.000Z" });
    const settled = makeThread("settled", {
      settledOverride: "settled",
      settledAt: "2026-11-22T09:00:00.000Z",
    });

    const result = buildNo3yStatusGroupedList({
      threads: [settled, snoozed, idle, working, completed, needsInput, pinned],
      pendingTasks: [makeDraft("d1", "Unsent prompt")],
      environmentId: null,
      projectRefs: null,
      searchQuery: "",
      statusFilter: "all",
      sortOrder: "status",
      grouping: { by: "status" },
      collapsedSections: new Set(),
      snoozedShelfExpanded: true,
      settledShelfExpanded: true,
      settledLimit: 10,
      now: NOW,
      openThreadKey: null,
      holds: createSidebarV2CompletedHoldTracker(),
    });

    const sections = result.items
      .filter((item) => item.type === "no3y-section-header")
      .map((item) => item.section);

    expect(sections).toEqual([
      "drafts",
      "pinned",
      "input",
      "done",
      "working",
      "idle",
      "snoozed",
      "settled",
    ]);
  });

  it("enforces fork roster visibility: hides subagents and all live project work, and automation runs unless pinned", () => {
    const regular = makeThread("regular");
    const automationHidden = withSourcePatch(makeThread("auto-run"), {
      scheduledTaskId: ScheduledTaskId.make("task-1"),
    });
    const automationPinned = withSourcePatch(
      makeThread("auto-pinned", { pinnedAt: "2026-11-22T11:30:00.000Z" }),
      { scheduledTaskId: ScheduledTaskId.make("task-1") },
    );
    const liveBot = withSourcePatch(makeThread("bot-1"), { tags: ["bot", "sprint"] });
    const botWorkHidden = withSourcePatch(makeThread("bot-work-1"), {
      tags: ["bot-work:bot-1"],
    });
    const botWorkPinned = withSourcePatch(
      makeThread("bot-work-pinned", { pinnedAt: "2026-11-22T11:31:00.000Z" }),
      { tags: ["bot-work:bot-1"] },
    );
    const archivedBot = withSourcePatch(
      makeThread("bot-archived", { archivedAt: "2026-11-22T08:00:00.000Z" }),
      { tags: ["bot", "sprint"] },
    );
    const orphanedBotWork = withSourcePatch(makeThread("bot-work-orphan"), {
      tags: ["bot-work:bot-archived"],
    });
    const subagent = makeThread("sub-1", {
      lineage: {
        parentThreadId: ThreadId.make("regular"),
        relationshipToParent: "subagent",
        rootThreadId: ThreadId.make("regular"),
      },
    });
    const chatThread = withSourcePatch(makeThread("chat-1"), { tags: ["chat"] });

    const result = buildNo3yStatusGroupedList({
      threads: [
        regular,
        automationHidden,
        automationPinned,
        liveBot,
        botWorkHidden,
        botWorkPinned,
        archivedBot,
        orphanedBotWork,
        subagent,
        chatThread,
      ],
      pendingTasks: [],
      environmentId: null,
      projectRefs: null,
      searchQuery: "",
      statusFilter: "all",
      sortOrder: "status",
      grouping: { by: "status" },
      collapsedSections: new Set(),
      snoozedShelfExpanded: true,
      settledShelfExpanded: true,
      settledLimit: 10,
      now: NOW,
      openThreadKey: null,
      holds: createSidebarV2CompletedHoldTracker(),
    });

    const listedIds = result.items
      .filter((item) => item.type === "no3y-thread")
      .map((item) => String(item.item.thread.id));

    expect(listedIds).toContain("regular");
    expect(listedIds).toContain("auto-pinned");
    // The Projects tab's work, so even a pin does not list it here.
    expect(listedIds).not.toContain("bot-work-pinned");
    expect(listedIds).toContain("bot-work-orphan");
    expect(listedIds).not.toContain("auto-run");
    expect(listedIds).not.toContain("bot-1");
    expect(listedIds).not.toContain("bot-work-1");
    expect(listedIds).not.toContain("sub-1");
    expect(listedIds).not.toContain("chat-1");

    const automationRuns = listNo3yAutomationRunThreads({
      threads: [regular, automationHidden, automationPinned],
    });
    expect(automationRuns.map((thread) => String(thread.id))).toEqual(["auto-run", "auto-pinned"]);
  });

  it("supports status filtering, timestamp sorting, and collapsed sections", () => {
    const olderIdle = makeThread("older", {
      createdAt: "2026-11-20T00:00:00.000Z",
      updatedAt: "2026-11-20T00:00:00.000Z",
    });
    const newerIdle = makeThread("newer", {
      createdAt: "2026-11-22T09:00:00.000Z",
      updatedAt: "2026-11-22T09:00:00.000Z",
    });
    const working = makeThread("working", {
      runtime: {
        status: "running",
        activeRunId: RunId.make("r-w"),
        providerInstanceId: ProviderInstanceId.make("codex"),
        providerName: null,
        lastError: null,
        updatedAt: NOW,
      },
    });

    const sorted = buildNo3yStatusGroupedList({
      threads: [olderIdle, newerIdle, working],
      pendingTasks: [],
      environmentId: null,
      projectRefs: null,
      searchQuery: "",
      statusFilter: "idle",
      sortOrder: "created_at",
      grouping: { by: "status" },
      collapsedSections: new Set(),
      snoozedShelfExpanded: true,
      settledShelfExpanded: true,
      settledLimit: 10,
      now: NOW,
      openThreadKey: null,
      holds: createSidebarV2CompletedHoldTracker(),
    });
    const threadIds = sorted.items
      .filter((item) => item.type === "no3y-thread")
      .map((item) => String(item.item.thread.id));
    expect(threadIds).toEqual(["newer", "older"]);

    const collapsed = buildNo3yStatusGroupedList({
      threads: [olderIdle, newerIdle],
      pendingTasks: [],
      environmentId: null,
      projectRefs: null,
      searchQuery: "",
      statusFilter: "all",
      sortOrder: "status",
      grouping: { by: "status" },
      collapsedSections: new Set(["idle"]),
      snoozedShelfExpanded: true,
      settledShelfExpanded: true,
      settledLimit: 10,
      now: NOW,
      openThreadKey: null,
      holds: createSidebarV2CompletedHoldTracker(),
    });
    expect(collapsed.items).toHaveLength(1);
    expect(collapsed.items[0]).toMatchObject({
      type: "no3y-section-header",
      section: "idle",
      count: 2,
      collapsed: true,
    });
  });

  describe("grouping", () => {
    const folder = (key: string, title: string, projectId: ProjectId) =>
      ({
        key,
        title,
        projectRefs: [{ environmentId: ENV_ID, projectId }],
      }) as unknown as HomeProjectScope;
    const ATLAS = folder("atlas", "Atlas", PROJECT_A);
    const SCRATCH = folder("scratch", "No folder", PROJECT_SCRATCH);
    const threads = [
      makeThread("atlas-idle"),
      makeThread("atlas-input", { hasPendingApprovals: true }),
      makeThread("scratch-idle", { projectId: PROJECT_SCRATCH }),
      makeThread("lost", { projectId: ProjectId.make("project-gone") }),
      makeThread("pinned", { pinnedAt: "2026-11-22T11:00:00.000Z" }),
      makeThread("settled", {
        settledOverride: "settled",
        settledAt: "2026-11-22T09:00:00.000Z",
      }),
    ];
    const outline = (
      overrides: Partial<Parameters<typeof buildNo3yStatusGroupedList>[0]>,
    ): string[] =>
      buildNo3yStatusGroupedList({
        threads,
        pendingTasks: [],
        environmentId: null,
        projectRefs: null,
        searchQuery: "",
        statusFilter: "all",
        sortOrder: "status",
        grouping: { by: "status" },
        collapsedSections: new Set(),
        snoozedShelfExpanded: false,
        settledShelfExpanded: false,
        settledLimit: 10,
        now: NOW,
        openThreadKey: null,
        holds: createSidebarV2CompletedHoldTracker(),
        ...overrides,
      }).items.map((item) => {
        if (item.type === "no3y-section-header") return `# ${item.section}`;
        if (item.type === "no3y-group-header") return `# ${item.title} (${item.count})`;
        if (item.type !== "no3y-thread") return item.type;
        return `${item.item.thread.id}${item.folderHidden ? "" : " +folder"}`;
      });

    it("groups active threads under their folders, between Pinned and the shelves", () => {
      const list = outline({ grouping: { by: "folder", folders: [SCRATCH, ATLAS] } });
      expect(list.slice(0, 5)).toEqual([
        "# pinned",
        "pinned +folder",
        "# No folder (1)",
        "scratch-idle",
        "# Atlas (2)",
      ]);
      expect(list.slice(5, 7).sort()).toEqual(["atlas-idle", "atlas-input"]);
      expect(list.slice(7)).toEqual(["# Unknown folder (1)", "lost", "# settled"]);
    });

    it("folds one folder, and applies the status filter inside folders", () => {
      expect(
        outline({
          grouping: { by: "folder", folders: [ATLAS, SCRATCH] },
          collapsedSections: new Set(["folder:atlas"]),
        }),
      ).toEqual([
        "# pinned",
        "pinned +folder",
        "# Atlas (2)",
        "# No folder (1)",
        "scratch-idle",
        "# Unknown folder (1)",
        "lost",
        "# settled",
      ]);
      expect(
        outline({ grouping: { by: "folder", folders: [ATLAS, SCRATCH] }, statusFilter: "input" }),
      ).toEqual(["# Atlas (1)", "atlas-input"]);
    });

    it("draws one run without grouping or with a single open folder, headed only below other sections", () => {
      const rest = threads.filter((thread) => thread.pinnedAt === null);
      for (const view of [
        { grouping: { by: "none" } },
        { grouping: { by: "folder", folders: [ATLAS] } },
        { grouping: { by: "folder", folders: [ATLAS, { ...SCRATCH, archived: true }] } },
      ] as const) {
        expect(outline(view)[2]).toBe("# Threads (4)");
        const unheaded = outline({ ...view, threads: rest });
        expect(unheaded).toHaveLength(5);
        expect(unheaded.filter((row) => row.startsWith("#"))).toEqual(["# settled"]);
      }
    });
  });

  it("holds a thread in Completed for 5 minutes after it transitions from Working to Idle", () => {
    const holds = createSidebarV2CompletedHoldTracker(5 * 60_000);
    const t0 = Date.parse(NOW);
    const running = makeThread("t1", {
      runtime: {
        status: "running",
        activeRunId: RunId.make("r1"),
        providerInstanceId: ProviderInstanceId.make("codex"),
        providerName: null,
        lastError: null,
        updatedAt: NOW,
      },
    });
    const idleNow = makeThread("t1", { runtime: null });

    buildNo3yStatusGroupedList({
      threads: [running],
      pendingTasks: [],
      environmentId: null,
      projectRefs: null,
      searchQuery: "",
      statusFilter: "all",
      sortOrder: "status",
      grouping: { by: "status" },
      collapsedSections: new Set(),
      snoozedShelfExpanded: false,
      settledShelfExpanded: false,
      settledLimit: 10,
      now: NOW,
      nowMs: t0,
      openThreadKey: null,
      holds,
    });

    const justFinished = buildNo3yStatusGroupedList({
      threads: [idleNow],
      pendingTasks: [],
      environmentId: null,
      projectRefs: null,
      searchQuery: "",
      statusFilter: "all",
      sortOrder: "status",
      grouping: { by: "status" },
      collapsedSections: new Set(),
      snoozedShelfExpanded: false,
      settledShelfExpanded: false,
      settledLimit: 10,
      now: NOW,
      nowMs: t0 + 60_000,
      openThreadKey: null,
      holds,
    });
    expect(justFinished.items[0]).toMatchObject({ type: "no3y-section-header", section: "done" });

    const afterHold = buildNo3yStatusGroupedList({
      threads: [idleNow],
      pendingTasks: [],
      environmentId: null,
      projectRefs: null,
      searchQuery: "",
      statusFilter: "all",
      sortOrder: "status",
      grouping: { by: "status" },
      collapsedSections: new Set(),
      snoozedShelfExpanded: false,
      settledShelfExpanded: false,
      settledLimit: 10,
      now: NOW,
      nowMs: t0 + 7 * 60_000,
      openThreadKey: null,
      holds,
    });
    expect(afterHold.items[0]).toMatchObject({ type: "no3y-section-header", section: "idle" });
  });
});

describe("selectNo3yNavPeekItems", () => {
  it("lists up to five threads per dock item: Threads by needs-you, working, completed, then recent; projects by what they need; chats", () => {
    const sentChatKeys = new Set([`${ENV_ID}:chat-2`]);
    // Peeks order by the latest message the user wrote, as the roster does.
    const running = (runId: string) => ({
      status: "running" as const,
      activeRunId: RunId.make(runId),
      providerInstanceId: ProviderInstanceId.make("codex"),
      providerName: null,
      lastError: null,
      updatedAt: NOW,
    });

    const workingThread = makeThread("w1", {
      latestUserAuthoredMessageAt: "2026-11-22T11:58:00.000Z",
      runtime: running("rw"),
    });
    const inputThread = makeThread("i1", {
      latestUserAuthoredMessageAt: "2026-11-22T11:30:00.000Z",
      hasPendingApprovals: true,
    });
    const idleOlder = makeThread("idle-old", {
      latestUserAuthoredMessageAt: "2026-11-22T09:00:00.000Z",
    });
    const idleNewer = makeThread("idle-new", {
      latestUserAuthoredMessageAt: "2026-11-22T11:59:00.000Z",
    });
    const idleMiddle = makeThread("idle-mid", {
      latestUserAuthoredMessageAt: "2026-11-22T10:30:00.000Z",
    });
    const idleOldest = makeThread("idle-oldest", {
      latestUserAuthoredMessageAt: "2026-11-22T08:00:00.000Z",
    });
    const settled = makeThread("settled", {
      latestUserAuthoredMessageAt: "2026-11-22T11:59:30.000Z",
      settledOverride: "settled",
    });
    const workingAutomation = withSourcePatch(
      makeThread("auto-w", {
        latestUserAuthoredMessageAt: "2026-11-22T11:58:00.000Z",
        runtime: running("ra"),
      }),
      { scheduledTaskId: ScheduledTaskId.make("sched-1") },
    );
    const chatOlder = withSourcePatch(
      makeThread("chat-1", {
        projectId: PROJECT_SCRATCH,
        latestUserAuthoredMessageAt: "2026-11-22T11:00:00.000Z",
      }),
      { tags: ["chat"] },
    );
    const chatNewer = makeThread("chat-2", {
      projectId: PROJECT_SCRATCH,
      latestUserAuthoredMessageAt: "2026-11-22T11:50:00.000Z",
    });

    const sprint = (id: string) => withSourcePatch(makeThread(id), { tags: ["bot", "sprint"] });
    const quietProject = sprint("project-quiet");
    const askingProject = sprint("project-asking");
    // Pinned, and still only its project's, never a Threads entry.
    const projectWork = withSourcePatch(
      makeThread("project-work", { hasPendingApprovals: true, pinnedAt: NOW }),
      { tags: ["bot-work:project-asking"] },
    );

    const threads = [
      quietProject,
      askingProject,
      projectWork,
      idleOlder,
      idleNewer,
      inputThread,
      idleMiddle,
      workingThread,
      idleOldest,
      settled,
      workingAutomation,
      chatOlder,
      chatNewer,
    ];
    const ids = (item: Parameters<typeof selectNo3yNavPeekItems>[0]["item"]) =>
      selectNo3yNavPeekItems({ item, threads, sentChatKeys, now: NOW }).map((entry) =>
        String(entry.thread.id),
      );

    expect(ids("threads")).toEqual(["i1", "w1", "idle-new", "idle-mid", "idle-old"]);
    expect(ids("projects")).toEqual(["project-asking", "project-quiet"]);
    expect(ids("chat")).toEqual(["chat-2", "chat-1"]);
    expect(ids("newAgent")).toEqual([]);
    expect(ids("settings")).toEqual([]);
  });
});

describe("bottom nav route resolution", () => {
  it("maps stack routes to active nav items", () => {
    expect(resolveActiveNo3yNavItem([{ name: "Home" }])).toBe("threads");
    expect(
      resolveActiveNo3yNavItem(
        [{ name: "Home" }, { name: "Thread" }, { name: "No3yProjectThreads" }],
        "chat",
      ),
    ).toBe("projects");
    expect(
      resolveActiveNo3yNavItem([
        { name: "Home" },
        { name: "No3yProjectThreads" },
        { name: "Thread", params: { threadId: "t1" } },
      ]),
    ).toBe("projects");
    expect(
      resolveActiveNo3yNavItem([{ name: "Home" }, { name: "Thread", params: { threadId: "t1" } }]),
    ).toBe("threads");
    expect(
      resolveActiveNo3yNavItem([
        { name: "Home" },
        { name: "Thread", params: { draft: { requestId: "1" } } },
      ]),
    ).toBe("newAgent");
    expect(
      resolveActiveNo3yNavItem([
        { name: "Home" },
        { name: "Settings" },
        { name: "SettingsScheduledTasks" },
      ]),
    ).toBe("settings");
    expect(
      resolveActiveNo3yNavItem([
        { name: "Home" },
        { name: "Settings" },
        { name: "SettingsScheduledTasks" },
        { name: "Thread", params: { threadId: "t1" } },
      ]),
    ).toBe("settings");
    expect(resolveActiveNo3yNavItem([{ name: "Home" }, { name: "Settings" }])).toBe("settings");
    expect(
      resolveActiveNo3yNavItem([
        { name: "Home" },
        { name: "Settings" },
        { name: "SettingsAppearance" },
      ]),
    ).toBe("settings");
    expect(resolveActiveNo3yNavItem([{ name: "Home" }, { name: "SettingsAuth" }])).toBeNull();
    // Home reads its own tab, and so does a thread pushed over it (a sent chat, a project).
    expect(resolveActiveNo3yNavItem([{ name: "Home" }], "chat")).toBe("chat");
    expect(resolveActiveNo3yNavItem([{ name: "Home" }, { name: "Thread" }], "projects")).toBe(
      "projects",
    );
    expect(
      resolveActiveNo3yNavItem([{ name: "Home" }, { name: "NewTaskProject" }], "newAgent"),
    ).toBe("newAgent");
  });
});

describe("resolveNo3yThreadCardStatusKind", () => {
  it("reads a `bot`-tagged thread's unread off the server's report, so a quiet wake stays read", () => {
    const woke = makeThread("bot-only", {
      lastVisitedAt: "2026-11-22T10:00:00.000Z",
      latestRun: {
        runId: RunId.make("wake"),
        status: "completed",
        requestedAt: "2026-11-22T11:00:00.000Z",
        startedAt: "2026-11-22T11:00:00.000Z",
        completedAt: "2026-11-22T11:01:00.000Z",
        assistantMessageId: null,
      },
    });
    const report = (at: string) => ({
      id: MessageId.make("message:report"),
      role: "assistant",
      text: "Rent is due Friday.",
      updatedAt: DateTime.makeUnsafe(at),
    });
    const quiet = withSourcePatch(woke, {
      tags: ["bot"],
      latestVisibleMessage: report("2026-11-22T09:00:00.000Z"),
    });
    const news = withSourcePatch(woke, {
      tags: ["bot"],
      latestVisibleMessage: report("2026-11-22T11:01:00.000Z"),
    });
    expect(resolveNo3yThreadCardStatusKind(quiet, { now: NOW, wokeAt: null })).toBe(
      resolveNo3yThreadCardStatusKind(makeThread("plain"), { now: NOW, wokeAt: null }),
    );
    expect(resolveNo3yThreadCardStatusKind(news, { now: NOW, wokeAt: null })).toBe(
      resolveNo3yThreadCardStatusKind(woke, { now: NOW, wokeAt: null }),
    );
    // A sprint keeps the ordinary rule: its finished turn reads as Completed whatever its report.
    const sprint = withSourcePatch(woke, {
      tags: ["bot", "sprint"],
      latestVisibleMessage: report("2026-11-22T09:00:00.000Z"),
    });
    expect(resolveNo3yThreadCardStatusKind(sprint, { now: NOW, wokeAt: null })).toBe(
      resolveNo3yThreadCardStatusKind(woke, { now: NOW, wokeAt: null }),
    );
  });
});
