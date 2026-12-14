// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/README.md` §4b and `.fork/customizations.yaml#fork-bot-work-threads`.
 * A bot's launched threads stay off the sidebar while their bot lists, its card says when they
 * need the owner, and its Threads panel groups them; the server tags them at launch.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProviderInstanceId, RunId, ThreadId } from "@t3tools/contracts";
import {
  FORK_BOT_THREAD_TAG,
  FORK_BOT_WORK_TAG_PREFIX,
  FORK_COORDINATOR_TAG,
  FORK_SPRINT_TAG,
} from "@t3tools/shared/forkBotTags";
import { describe, expect, it } from "vite-plus/test";

import { filterSidebarV2VisibleThreads } from "../custom/forkSidebarVisibleThreads";
import { resolveSidebarRouteReveal } from "../components/sidebar/routeReveal";
import {
  botThreadsPanelBotId,
  botWorkByBot,
  botWorkStatusText,
  filterBotWork,
  groupBotWork,
  withBotWorkAttention,
} from "../custom/bots/botWork";
import { botWorkRowRef } from "../custom/bots/botWorkRoster";
import {
  toggleBotThreadsPanel,
  useBotThreadsPanelStore,
} from "../custom/bots/botThreadsPanelStore";
import {
  BOT_THREADS_PANEL_MIN_WIDTH,
  CONVERSATION_MIN_BESIDE_TWO_PANELS,
  inlinePanelRoom,
  stageFitsBothPanels,
} from "../custom/bots/stagePanels";
import { resolveSidebarV2CardStatus } from "../custom/sidebarV2CardStatus";
import { useRightPanelStore } from "../rightPanelStore";
import { makeThreadFixture } from "../test-fixtures";
import type { Thread } from "../types";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const chatView = readSibling("../components/ChatView.tsx");
const sidebar = readSibling("../components/Sidebar.tsx");
const panelControls = readSibling("../components/chat/PanelLayoutControls.tsx");
const inlineSize = readSibling("../hooks/usePreviewPanelInlineSize.ts");
const launch = readSibling("../../../server/src/orchestration-v2/ThreadLaunchService.ts");
const mcp = readSibling("../../../server/src/mcp/OrchestratorMcpService.ts");
const launchTool = readSibling("../../../server/src/mcp/toolkits/project/handlers.ts");
const server = readSibling("../../../server/src/server.ts");
const wakeHold = readSibling("../../../server/src/scheduledTasks/forkScheduledWakeHold.ts");
const threadsPanel = readSibling("../custom/bots/BotThreadsPanel.tsx");

const AT = "2026-11-14T12:00:00.000Z";

function runtime(status: "running" | "failed" | "idle"): NonNullable<Thread["runtime"]> {
  return {
    status,
    activeRunId: null,
    providerInstanceId: ProviderInstanceId.make("codex"),
    providerName: null,
    lastError: null,
    updatedAt: AT,
  };
}

function withTags(thread: Thread, tags: ReadonlyArray<string>): Thread {
  return { ...thread, source: { ...thread.source, tags } };
}

/** A sprint: the one bot the sidebar lists. */
function bot(id: string, overrides: Partial<Thread> = {}): Thread {
  return withTags(makeThreadFixture({ id: id as Thread["id"], ...overrides }), [
    FORK_BOT_THREAD_TAG,
    FORK_SPRINT_TAG,
  ]);
}

/** A thread the bot `owner` launched. */
function work(id: string, owner: string, overrides: Partial<Thread> = {}): Thread {
  return withTags(makeThreadFixture({ id: id as Thread["id"], ...overrides }), [
    `${FORK_BOT_WORK_TAG_PREFIX}${owner}`,
  ]);
}

const ids = (threads: ReadonlyArray<Thread>) => threads.map((thread) => thread.id);

describe("fork guard: fork-bot-work-threads", () => {
  it("keeps a bot's work off the sidebar while its bot lists, unless pinned", () => {
    const threads = [
      makeThreadFixture({ id: "mine" as Thread["id"] }),
      bot("mail"),
      work("mail-fix", "mail"),
      work("mail-kept", "mail", { pinnedAt: AT }),
      bot("retired", { archivedAt: AT }),
      work("retired-fix", "retired"),
      work("orphan-fix", "deleted-bot"),
    ];
    expect(ids(filterSidebarV2VisibleThreads(threads, null, new Set()))).toEqual([
      "mine",
      "mail-kept",
      "retired-fix",
      "orphan-fix",
    ]);
  });

  it("keeps linked work on its machine and attributes it only to its scoped lead", () => {
    const lead = bot("glean");
    const remote = EnvironmentId.make("dolores-2");
    const source = work("fix", "unused", {
      environmentId: remote,
      hasPendingUserInput: true,
    });
    const child = {
      ...source,
      source: {
        ...source.source,
        tags: [],
        forkWorkOwner: { environmentId: lead.environmentId, threadId: lead.id, joinedAtMs: 0 },
      },
    };
    const local = work("local", "glean", { environmentId: remote });
    const threads = [lead, child, local];
    const host = scopeThreadRef(lead.environmentId, lead.id);
    expect(ids(filterSidebarV2VisibleThreads(threads, null, new Set()))).toEqual(["local"]);
    expect(botWorkRowRef(child.id, remote, threads)).toEqual(host);
    expect(botWorkByBot(threads).get(scopedThreadKey(host))?.attention?.count).toBe(1);
    expect(
      groupBotWork(threads, host, () => undefined).flatMap((group) =>
        group.rows.map((row) => row.thread),
      ),
    ).toEqual([child]);
    expect(ids(filterSidebarV2VisibleThreads([child], null, new Set()))).toEqual(["fix"]);
  });

  it("never widens the project scope for work the sidebar leaves out", () => {
    const threads = [
      bot("mail"),
      work("mail-fix", "mail"),
      makeThreadFixture({ id: "mine" as Thread["id"] }),
    ];
    const reveal = (key: string) =>
      resolveSidebarRouteReveal({
        reveal: { observedKey: null, pendingKey: null },
        routeKey: key,
        routeKeyInPlace: false,
        isSearching: false,
        scopedProjectKeys: new Set(["environment-test:another-project"]),
        delegatedUnderParent: new Set(),
        findThread: (candidate) =>
          threads.find((thread) => `${thread.environmentId}:${thread.id}` === candidate),
      });
    expect(reveal("environment-test:mail-fix").widensScope).toBe(false);
    expect(reveal("environment-test:mine").widensScope).toBe(true);
  });

  it("lights the bot's card while one of its threads is open", () => {
    const threads = [bot("mail"), work("mail-fix", "mail"), work("kept", "mail", { pinnedAt: AT })];
    const env = threads[0]!.environmentId;
    expect(botWorkRowRef(ThreadId.make("mail-fix"), env, threads).threadId).toBe("mail");
    expect(botWorkRowRef(ThreadId.make("kept"), env, threads).threadId).toBe("kept");
  });

  it("puts what needs the owner on the bot's card ahead of its idle states", () => {
    const threads = [
      bot("mail"),
      work("asks", "mail", { hasPendingUserInput: true }),
      work("approves", "mail", { hasPendingApprovals: true }),
      work("broke", "mail", { runtime: runtime("failed") }),
      work("pinned", "mail", { hasPendingApprovals: true, pinnedAt: AT }),
      work("settled", "mail", { runtime: runtime("failed"), settledOverride: "settled" }),
      // Settled, then blocked on the owner again: it counts. A failure opened since does not.
      work("asks-again", "mail", { hasPendingUserInput: true, settledOverride: "settled" }),
      work("read", "mail", {
        runtime: runtime("failed"),
        updatedAt: "2026-11-14T10:00:00.000Z",
        lastVisitedAt: AT,
      }),
    ];
    const mailWork = botWorkByBot(threads).get("environment-test:mail");
    const attention = mailWork?.attention ?? null;
    expect(attention).toEqual({ status: "approval", count: 4 });
    expect(botWorkStatusText(attention!)).toBe("4 threads need you");
    const sections = new Map(
      groupBotWork(
        threads,
        { environmentId: "environment-test", threadId: "mail" },
        () => undefined,
      ).map((group) => [group.key, ids(group.rows.map((row) => row.thread))]),
    );
    expect(sections.get("settled")).toEqual(["settled"]);
    expect(sections.get("input")).toContain("asks-again");
    expect(botWorkStatusText({ status: "failed", count: 1 })).toBe("A thread failed");

    const idle = resolveSidebarV2CardStatus(bot("mail"), {
      lastVisitedAt: undefined,
      wokeAt: null,
    });
    expect(withBotWorkAttention(idle, mailWork)).toMatchObject({
      status: "approval",
      topStatus: { label: "Needs approval" },
      botWork: attention,
    });
    const busy = resolveSidebarV2CardStatus(bot("mail", { runtime: runtime("running") }), {
      lastVisitedAt: undefined,
      wokeAt: null,
    });
    expect(withBotWorkAttention(busy, mailWork)).toMatchObject({
      status: "working",
      botWork: null,
    });
  });

  it("draws a bot at work as working: its own turn, waiting on a thread too, or its work running", () => {
    const card = (thread: Thread) =>
      resolveSidebarV2CardStatus(thread, { lastVisitedAt: undefined, wokeAt: null });
    const workOf = (threads: ReadonlyArray<Thread>) =>
      botWorkByBot(threads).get("environment-test:mail") ?? null;
    const working = (threads: ReadonlyArray<Thread>) => workOf(threads)?.working === true;
    const waits = bot("mail", { runtime: runtime("running"), blockedOnThreadWait: true });
    expect(working([waits])).toBe(true);
    expect(working([bot("mail"), work("runs", "mail", { runtime: runtime("running") })])).toBe(
      true,
    );
    // A guest's message on a pinned thread, still running, does not hide it.
    const guest = work("guest", "mail", {
      runtime: runtime("running"),
      pinnedAt: AT,
      pendingGuestMessageCount: 1,
    });
    expect(working([bot("mail"), guest])).toBe(true);
    const subagent = makeThreadFixture({
      id: "sub" as Thread["id"],
      runtime: runtime("running"),
      lineage: {
        rootThreadId: ThreadId.make("mail"),
        parentThreadId: ThreadId.make("mail"),
        relationshipToParent: "subagent",
      },
    });
    expect(working([bot("mail"), subagent])).toBe(true);
    expect(working([bot("mail"), work("idle", "mail")])).toBe(false);
    expect(
      working([
        bot("mail"),
        work("put-away", "mail", { runtime: runtime("running"), archivedAt: AT }),
      ]),
    ).toBe(false);

    const runs = { attention: null, working: true };
    expect(withBotWorkAttention(card(waits), runs)).toMatchObject({
      status: "working",
      topStatus: { mark: "working" },
      botWork: null,
    });
    const asks = { attention: { status: "approval", count: 1 }, working: true } as const;
    expect(withBotWorkAttention(card(waits), asks).status).toBe("approval");
    // An unread report or a wake is news: running work does not cover it.
    const unread = { ...card(bot("mail")), isUnread: true, kind: "done" } as const;
    expect(withBotWorkAttention(unread, runs).kind).toBe("done");
    const woke = resolveSidebarV2CardStatus(bot("mail"), { lastVisitedAt: undefined, wokeAt: AT });
    expect(withBotWorkAttention(woke, runs).kind).toBe("woke");
    // Idle with only a roster still alive, nothing of it running: Monitoring.
    const monitors = bot("mail", {
      runtime: runtime("idle"),
      pendingBackgroundTasks: [
        { taskId: "bg-1", description: "Watch build", kind: "monitor", awaited: true },
      ],
    });
    expect(working([monitors])).toBe(false);
    expect(withBotWorkAttention(card(monitors), workOf([monitors])).topStatus?.mark).toBe(
      "monitoring",
    );
  });

  it("groups a bot's work by the sidebar's status sections, what needs the owner first", () => {
    const completedRun = {
      runId: RunId.make("run:done"),
      status: "completed" as const,
      requestedAt: "2026-11-14T10:00:00.000Z",
      startedAt: "2026-11-14T10:00:00.000Z",
      completedAt: "2026-11-14T10:05:00.000Z",
      assistantMessageId: null,
    };
    const threads = [
      bot("mail"),
      work("running", "mail", { runtime: runtime("running") }),
      work("done", "mail", {
        runtime: null,
        latestRun: completedRun,
        lastVisitedAt: "2026-11-14T09:00:00.000Z",
      }),
      work("asks", "mail", { hasPendingUserInput: true }),
      makeThreadFixture({
        id: "helper" as Thread["id"],
        runtime: runtime("running"),
        lineage: {
          rootThreadId: ThreadId.make("mail"),
          parentThreadId: ThreadId.make("mail"),
          relationshipToParent: "subagent",
        },
      }),
      work("put-away", "mail", { archivedAt: AT }),
      work("elsewhere", "gym", { runtime: runtime("running") }),
    ];
    const groups = groupBotWork(
      threads,
      { environmentId: "environment-test", threadId: "mail" },
      (thread) => thread.lastVisitedAt ?? undefined,
    );
    expect(groups.map((group) => [group.label, ids(group.rows.map((row) => row.thread))])).toEqual([
      ["Needs input", ["asks"]],
      ["Completed", ["done"]],
      ["Working", ["running", "helper"]],
    ]);
    expect(
      groupBotWork(
        threads,
        { environmentId: "environment-test", threadId: "gym" },
        () => undefined,
      ),
    ).toHaveLength(1);
    expect(
      groupBotWork(
        [bot("new")],
        { environmentId: "environment-test", threadId: "new" },
        () => undefined,
      ),
    ).toEqual([]);
  });

  it("puts a stopped thread whose own PR is ready to merge in Ready to merge, under Needs input", () => {
    const pr = (number: number, checksState: "passing" | "failing" | "pending") => ({
      host: "github.com",
      repository: "o/r",
      number,
      url: `https://github.com/o/r/pull/${number}`,
      source: "created" as const,
      linkedAt: AT,
      snapshot: {
        state: "open" as const,
        title: `PR ${number}`,
        headBranch: `branch-${number}`,
        baseBranch: "main",
        isDraft: false,
        updatedAt: null,
        syncedAt: AT,
        checksState,
        mergeability: "mergeable" as const,
      },
      stack: null,
    });
    const finished = {
      runtime: null,
      latestRun: {
        runId: RunId.make("run:done"),
        status: "completed" as const,
        requestedAt: "2026-11-14T10:00:00.000Z",
        startedAt: "2026-11-14T10:00:00.000Z",
        completedAt: "2026-11-14T10:05:00.000Z",
        assistantMessageId: null,
      },
      lastVisitedAt: "2026-11-14T09:00:00.000Z",
    };
    const threads = [
      work("ready", "mail", { ...finished, pullRequests: [pr(1, "passing")] }),
      work("ready-settled", "mail", {
        ...finished,
        settledOverride: "settled",
        settledAt: AT,
        pullRequests: [pr(2, "passing")],
      }),
      work("ready-asks", "mail", {
        hasPendingUserInput: true,
        pullRequests: [pr(3, "passing")],
      }),
      work("ready-running", "mail", {
        runtime: runtime("running"),
        pullRequests: [pr(4, "passing")],
      }),
      work("failing", "mail", { ...finished, pullRequests: [pr(5, "failing")] }),
    ];
    const groups = groupBotWork(
      threads,
      { environmentId: "environment-test", threadId: "mail" },
      (thread) => thread.lastVisitedAt ?? undefined,
    );
    expect(groups.map((group) => [group.label, ids(group.rows.map((row) => row.thread))])).toEqual([
      ["Needs input", ["ready-asks"]],
      ["Ready to merge", ["ready"]],
      ["Completed", ["failing"]],
      ["Working", ["ready-running"]],
      ["Settled", ["ready-settled"]],
    ]);
    // The section reads the PR as it stands: a re-run of its checks moves it back out until
    // they pass, and the grouping holds no memory between calls.
    const rerun = (checksState: "passing" | "pending") =>
      groupBotWork(
        [work("rerun", "mail", { ...finished, pullRequests: [pr(6, checksState)] })],
        { environmentId: "environment-test", threadId: "mail" },
        (thread) => thread.lastVisitedAt ?? undefined,
      ).map((group) => group.label);
    expect(rerun("passing")).toEqual(["Ready to merge"]);
    expect(rerun("pending")).toEqual(["Completed"]);
    expect(rerun("passing")).toEqual(["Ready to merge"]);
  });

  it("orders each section by the chosen sort, and narrows by search, status and project", () => {
    const at = (minute: number) => `2026-11-14T10:${String(minute).padStart(2, "0")}:00.000Z`;
    const row = (id: string, created: number, active: number, extra: Partial<Thread> = {}) =>
      work(id, "mail", {
        title: id,
        createdAt: at(created),
        updatedAt: at(active),
        latestUserMessageAt: at(active),
        runtime: runtime("running"),
        ...extra,
      });
    const threads = [
      bot("mail"),
      row("Beta", 1, 30),
      row("alpha", 2, 10, { branch: "t3/Retry-Webhooks" }),
      row("gamma", 3, 20, { projectId: "other" as Thread["projectId"] }),
      row("asks", 4, 40, { runtime: null, hasPendingUserInput: true }),
    ];
    const mail = { environmentId: "environment-test", threadId: "mail" };
    const working = (sort: Parameters<typeof groupBotWork>[3]) =>
      ids(
        groupBotWork(threads, mail, () => undefined, sort)
          .find((group) => group.key === "working")!
          .rows.map((entry) => entry.thread),
      );
    expect(working(undefined)).toEqual(["Beta", "gamma", "alpha"]);
    expect(working("newest")).toEqual(["gamma", "alpha", "Beta"]);
    expect(working("oldest")).toEqual(["Beta", "alpha", "gamma"]);
    expect(working("title")).toEqual(["alpha", "Beta", "gamma"]);

    const groups = groupBotWork(threads, mail, () => undefined);
    const none = { query: "", groups: new Set<never>(), projectIds: new Set<string>() };
    const kept = (filter: Partial<Parameters<typeof filterBotWork>[1]>) =>
      filterBotWork(groups, { ...none, ...filter }).map((group) => [
        group.key,
        ids(group.rows.map((entry) => entry.thread)),
      ]);
    expect(filterBotWork(groups, none)).toBe(groups);
    // A query matches a title or a branch, in any case; a section left empty is dropped.
    expect(kept({ query: " BET " })).toEqual([["working", ["Beta"]]]);
    expect(kept({ query: "webhooks" })).toEqual([["working", ["alpha"]]]);
    expect(kept({ groups: new Set(["input"] as const) })).toEqual([["input", ["asks"]]]);
    expect(kept({ projectIds: new Set(["environment-test:other"]) })).toEqual([
      ["working", ["gamma"]],
    ]);
    expect(kept({ query: "nothing" })).toEqual([]);
  });

  it("keeps the server's link at launch and the panel in the stage", () => {
    expect(launch).toMatch(
      /yield\* linkForkBotWork\(threads, \{\s*commandId: input\.commandId,\s*threadId,\s*botId: forkBotId,?\s*\}\);/u,
    );
    expect(mcp).toContain(
      "yield* linkForkBotWork(threadManagement, { commandId, threadId, botId: forkBotId });",
    );
    expect(launchTool).toContain("{ launchedBy: caller.id }");
    // The bot's limits for its threads live in CREW.md, which the server adds to each launch.
    expect(launch).toContain(": yield* forkBotCrewRules(forkBotId, input.initialMessage.text)");
    expect(mcp).toContain("yield* threadLaunch.withForkBotCrewRules(forkBotId, request.prompt)");
    expect(chatView).toContain("<SprintPanel");
    expect(chatView).toContain("<CoordinatorPanel");
    expect(sidebar).toContain("openBotWorkOnPick(threadRef);");
    expect(panelControls).toContain("<BotThreadsPanelToggle threadRef={botThreadsThreadRef} />");
    // The Threads panel counts the right panel at its minimum, so the list keeps its width.
    expect(inlineSize).toContain("otherInlinePanelsWidth(row, host, options.otherPanels)");
    expect(readSibling("../custom/bots/BotThreadsPanel.tsx")).toContain('otherPanels: "minimum"');
    expect(inlineSize).toContain("readonly floorWidth?: number | undefined;");
  });

  // fork-bot-work-reports, fork-bot-crew-rules.
  it("reports a bot's work back to it and carries its crew rules", () => {
    expect(server).toContain("yield* ForkBotWorkReports.ForkBotWorkReports;");
    expect(launch).toContain(": yield* forkBotCrewRules(forkBotId, input.initialMessage.text)");
    expect(wakeHold).toContain('if (shell?.archivedAt != null) return "skip";');
    expect(threadsPanel).toContain("openSidebarThreadMenu(ref, {");
  });

  it("keeps the conversation widest with both panels open, and holds one panel where both do not fit", () => {
    // The sizing hook keeps 360px of the room for the conversation, and caps a panel at the rest.
    const cap = (rowWidth: number, otherPanelsWidth: number, floor: number) =>
      Math.max(floor, inlinePanelRoom({ rowWidth, otherPanelsWidth, siblingMinWidth: 360 }) - 360);
    // One panel alone: the row less 360, as on custom.
    expect(inlinePanelRoom({ rowWidth: 1184, otherPanelsWidth: 0, siblingMinWidth: 360 })).toBe(
      1184,
    );
    // Both open, the conversation keeps 480: the right panel beside a 320px Threads panel.
    expect(cap(1184, 320, 360)).toBe(384);
    expect(1184 - 320 - cap(1184, 320, 360)).toBe(CONVERSATION_MIN_BESIDE_TWO_PANELS);
    expect(cap(1440, 320, 360)).toBe(640);
    // The Threads panel beside the right panel goes down to its own 280.
    expect(cap(1184, 540, BOT_THREADS_PANEL_MIN_WIDTH)).toBe(BOT_THREADS_PANEL_MIN_WIDTH);
    expect(stageFitsBothPanels(1120)).toBe(true);
    expect(stageFitsBothPanels(1119)).toBe(false);
  });

  it("shows a bot's panel on the bot and on each of its threads, and nowhere else", () => {
    const mail = bot("mail");
    const subagentOf = (parent: string) =>
      makeThreadFixture({
        id: "helper" as Thread["id"],
        lineage: {
          rootThreadId: ThreadId.make(parent),
          parentThreadId: ThreadId.make(parent),
          relationshipToParent: "subagent",
        },
      });
    expect(botThreadsPanelBotId(mail, null)).toBe("mail");
    expect(botThreadsPanelBotId(work("fix", "mail"), mail)).toBe("mail");
    expect(botThreadsPanelBotId(work("kept", "mail", { pinnedAt: AT }), mail)).toBe("mail");
    expect(botThreadsPanelBotId(subagentOf("mail"), mail)).toBe("mail");
    expect(
      botThreadsPanelBotId(subagentOf("plain"), makeThreadFixture({ id: "plain" as Thread["id"] })),
    ).toBeNull();
    expect(botThreadsPanelBotId(work("orphan", "gone"), null)).toBeNull();
    // An archived bot's threads are ordinary threads again.
    expect(botThreadsPanelBotId(work("fix", "mail"), bot("mail", { archivedAt: AT }))).toBeNull();
    expect(
      botThreadsPanelBotId(makeThreadFixture({ id: "mine" as Thread["id"] }), null),
    ).toBeNull();
    // A coordinator (fork-coordinator-threads) shows its own panel, on itself and its children.
    const lead = withTags(makeThreadFixture({ id: "lead" as Thread["id"] }), [
      FORK_COORDINATOR_TAG,
    ]);
    expect(botThreadsPanelBotId(lead, null)).toBe("lead");
    expect(botThreadsPanelBotId(subagentOf("lead"), lead)).toBe("lead");
    expect(botThreadsPanelBotId(subagentOf("lead"), { ...lead, archivedAt: AT })).toBeNull();
  });

  it("restores a maximized right panel so the Threads toggle always shows the panel", () => {
    const botRef = scopeThreadRef("env-1" as EnvironmentId, ThreadId.make("mail"));
    const threadRef = scopeThreadRef("env-1" as EnvironmentId, ThreadId.make("fix"));
    const rightPanel = () => useRightPanelStore.getState().byThreadKey[scopedThreadKey(threadRef)];
    const botOpen = () =>
      useBotThreadsPanelStore.getState().openByBotKey[scopedThreadKey(botRef)] === true;
    const toggle = () => toggleBotThreadsPanel({ botRef, threadRef, trigger: null });
    useRightPanelStore.setState({ byThreadKey: {} });
    useBotThreadsPanelStore.setState({ openByBotKey: {} });
    useRightPanelStore.getState().open(threadRef, "diff");

    useRightPanelStore.getState().setMaximized(threadRef, true);
    toggle();
    expect(botOpen()).toBe(true);
    expect(rightPanel()?.maximized).toBeUndefined();
    // Already set open, held shut by the maximized panel: restoring shows it, not a close.
    useRightPanelStore.getState().setMaximized(threadRef, true);
    toggle();
    expect(botOpen()).toBe(true);
    expect(rightPanel()?.maximized).toBeUndefined();
    toggle();
    expect(botOpen()).toBe(false);
    // A closed right panel can keep a stale `maximized`: it holds nothing, so the toggle acts.
    toggle();
    useRightPanelStore.getState().setMaximized(threadRef, true);
    useRightPanelStore.getState().close(threadRef);
    expect(rightPanel()?.maximized).toBe(true);
    toggle();
    expect(botOpen()).toBe(false);
  });
});
