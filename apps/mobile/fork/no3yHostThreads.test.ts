import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { threadSearchMatchKey } from "@t3tools/client-runtime/state/thread-search";
import {
  EnvironmentId,
  ProjectId,
  RunId,
  ScheduledTaskId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadShellFixture } from "../src/test-fixtures";
import { createSidebarV2CompletedHoldTracker } from "./forkStatusGrouping";
import { buildNo3yStatusGroupedList, type No3yHostListItem } from "./mobileStatusGrouping";

const ENV = EnvironmentId.make("env-1");
const OTHER_ENV = EnvironmentId.make("env-2");
const PROJECT = ProjectId.make("project-a");
const NOW = "2026-11-29T12:00:00.000Z";

function thread(
  id: string,
  tags: ReadonlyArray<string> = [],
  overrides: Partial<EnvironmentThreadShell> = {},
): EnvironmentThreadShell {
  const shell = makeThreadShellFixture({
    environmentId: ENV,
    id: ThreadId.make(id),
    projectId: PROJECT,
    title: `Thread ${id}`,
    createdAt: "2026-11-29T10:00:00.000Z",
    updatedAt: "2026-11-29T10:00:00.000Z",
    lastVisitedAt: "2026-11-29T10:05:00.000Z",
    latestUserMessageAt: "2026-11-29T10:00:00.000Z",
    latestUserAuthoredMessageAt: "2026-11-29T10:00:00.000Z",
    ...overrides,
  });
  return { ...shell, source: { ...shell.source, tags } as EnvironmentThreadShell["source"] };
}

const needsYou = { hasPendingApprovals: true };
const working = {
  runtime: {
    status: "running",
    activeRunId: RunId.make("run"),
    providerInstanceId: ProviderInstanceId.make("codex"),
    providerName: null,
    lastError: null,
    updatedAt: NOW,
  },
} satisfies Partial<EnvironmentThreadShell>;
const completed = {
  lastVisitedAt: "2026-11-29T10:00:00.000Z",
  latestRun: {
    runId: RunId.make("done"),
    status: "completed",
    requestedAt: "2026-11-29T10:00:00.000Z",
    startedAt: "2026-11-29T10:01:00.000Z",
    completedAt: "2026-11-29T10:10:00.000Z",
    assistantMessageId: null,
  },
} satisfies Partial<EnvironmentThreadShell>;

function delegated(id: string, parent: string, overrides: Partial<EnvironmentThreadShell> = {}) {
  return thread(`thread:delegated-task:${id}`, [], {
    lineage: {
      rootThreadId: ThreadId.make(parent),
      parentThreadId: ThreadId.make(parent),
      relationshipToParent: "subagent",
    },
    ...overrides,
  });
}

type BuildInput = Parameters<typeof buildNo3yStatusGroupedList>[0];

function build(threads: ReadonlyArray<EnvironmentThreadShell>, options: Partial<BuildInput> = {}) {
  return buildNo3yStatusGroupedList({
    threads,
    pendingTasks: [],
    environmentId: null,
    projectRefs: null,
    searchQuery: "",
    statusFilter: "all",
    sortOrder: "status",
    collapsedSections: new Set(),
    snoozedShelfExpanded: true,
    settledShelfExpanded: true,
    settledLimit: 50,
    now: NOW,
    openThreadKey: null,
    holds: createSidebarV2CompletedHoldTracker(),
    ...options,
  });
}

/** Each item as one readable line: a header, a host row or a thread row. */
function layout(threads: ReadonlyArray<EnvironmentThreadShell>, options: Partial<BuildInput> = {}) {
  return build(threads, options).items.map((item) => {
    switch (item.type) {
      case "no3y-host-header":
      case "no3y-section-header":
        return `# ${item.section}`;
      case "no3y-host":
        return `host ${item.thread.id}`;
      case "no3y-thread":
        return item.item.thread.id;
      case "no3y-pending":
        return item.pendingTask.key;
    }
  });
}

function hostRow(threads: ReadonlyArray<EnvironmentThreadShell>, id: string) {
  return build(threads).items.find(
    (item): item is No3yHostListItem => item.type === "no3y-host" && item.thread.id === id,
  );
}

describe("Sprints and Coordinators sections", () => {
  const petal = thread("petal", ["bot", "mascot:Heart"]);
  const sprint = thread("sprint", ["bot", "sprint"], { title: "no3y code" });
  const coordinator = thread("coordinator", ["coordinator"], { title: "Café rollout" });
  const plain = thread("plain");

  it("lists a sprint and a coordinator in their sections above the status groups, and nowhere else", () => {
    const threads = [petal, sprint, coordinator, plain];
    expect(layout(threads)).toEqual([
      "# sprints",
      "host sprint",
      "# coordinators",
      "host coordinator",
      "# idle",
      // A thread tagged `bot` alone (a Petal from before) is an ordinary thread, as on web.
      "petal",
      "plain",
    ]);
  });

  it("orders each section oldest first, and folds a section", () => {
    const newer = thread("newer", ["bot", "sprint"], { createdAt: "2026-11-29T11:00:00.000Z" });
    const archived = thread("archived", ["bot", "sprint"], { archivedAt: NOW });
    expect(layout([newer, archived, sprint])).toEqual(["# sprints", "host sprint", "host newer"]);
    expect(layout([newer, sprint], { collapsedSections: new Set(["sprints"]) })).toEqual([
      "# sprints",
    ]);
  });

  it("keeps a snoozed or settled coordinator on its shelf, where it can be woken", () => {
    const snoozed = thread("snoozed", ["coordinator"], {
      snoozedUntil: "2026-11-29T18:00:00.000Z",
    });
    const settled = thread("settled", ["coordinator"], {
      settledOverride: "settled",
      settledAt: "2026-11-29T11:00:00.000Z",
    });
    expect(layout([snoozed, settled])).toEqual(["# snoozed", "snoozed", "# settled", "settled"]);
  });

  it("searches hosts as it searches threads: folded accents, and the jump to a message", () => {
    expect(layout([coordinator, plain], { searchQuery: "cafe" })).toEqual([
      "# coordinators",
      "host coordinator",
    ]);
    const matchKey = threadSearchMatchKey({ environmentId: ENV, threadId: sprint.id });
    const found = build([sprint, plain], {
      searchQuery: "in a message",
      matchedThreadKeys: new Set([matchKey]),
    });
    expect(found.items.map((item) => item.type)).toEqual(["no3y-host-header", "no3y-host"]);
    expect(found.contentOnlyThreadKeys.has(matchKey)).toBe(true);
    // A folded section stays folded while searching, so its chevron still works.
    expect(
      layout([coordinator], { searchQuery: "cafe", collapsedSections: new Set(["coordinators"]) }),
    ).toEqual(["# coordinators"]);
  });

  it("follows the environment, project, chat and automation filters", () => {
    const elsewhere = thread("elsewhere", ["bot", "sprint"], { environmentId: OTHER_ENV });
    expect(layout([sprint, elsewhere], { environmentId: OTHER_ENV })).toEqual([
      "# sprints",
      "host elsewhere",
    ]);
    expect(
      layout([sprint], {
        projectRefs: [{ environmentId: ENV, projectId: ProjectId.make("other") }],
      }),
    ).toEqual([]);
    expect(layout([thread("chat", ["chat", "coordinator"])], { excludeChatThreads: true })).toEqual(
      [],
    );
    const scheduled = thread("scheduled", ["bot", "sprint"]);
    expect(
      layout([
        {
          ...scheduled,
          source: { ...scheduled.source, scheduledTaskId: ScheduledTaskId.make("task") },
        },
      ]),
    ).toEqual([]);
  });

  it("follows the status filter by each host's own status, as Pinned does", () => {
    const asking = thread("asking", ["coordinator"], needsYou);
    expect(layout([coordinator, asking], { statusFilter: "input" })).toEqual([
      "# coordinators",
      "host asking",
      // The asking coordinator is not also listed under Needs input.
    ]);
  });

  it("counts a sprint's children that need you, work and completed", () => {
    const work = (id: string, overrides: Partial<EnvironmentThreadShell> = {}) =>
      thread(id, ["bot-work:sprint"], overrides);
    const threads = [
      sprint,
      work("asks", needsYou),
      work("asks-too", needsYou),
      work("runs", working),
      work("finished", completed),
      // Read and idle, settled, snoozed or archived children count nowhere.
      work("idle"),
      work("settled", { ...completed, settledOverride: "settled" }),
      work("snoozed", { ...completed, snoozedUntil: "2026-11-29T18:00:00.000Z" }),
      work("archived", { ...working, archivedAt: NOW }),
      // Another sprint's work, and the same id on another machine, are not this sprint's.
      thread("other", ["bot-work:another"], needsYou),
      thread("far", ["bot-work:sprint"], { ...needsYou, environmentId: OTHER_ENV }),
      // A subagent of the sprint is its child too, as on the Mac's Threads panel.
      delegated("helper", "sprint", working),
    ];
    expect(hostRow(threads, "sprint")?.counts).toEqual({ input: 2, working: 2, done: 1 });
  });

  it("counts a coordinator's delegated children, and nothing for a host without any", () => {
    const threads = [
      coordinator,
      sprint,
      delegated("a", "coordinator", needsYou),
      delegated("b", "coordinator", completed),
      delegated("c", "coordinator", completed),
    ];
    expect(hostRow(threads, "coordinator")?.counts).toEqual({ input: 1, working: 0, done: 2 });
    expect(hostRow(threads, "sprint")?.counts).toEqual({ input: 0, working: 0, done: 0 });
  });

  it("previews three project threads including unread results, keeping coordinator PRs separate", () => {
    const pr = (number: number, snapshot: object) =>
      ({
        pullRequests: [
          {
            host: "github.com",
            repository: "o/r",
            number,
            url: `https://github.com/o/r/pull/${number}`,
            source: "created",
            stack: null,
            snapshot: { title: `PR ${number}`, state: "open", isDraft: false, ...snapshot },
          },
        ],
      }) as unknown as Partial<EnvironmentThreadShell>;
    const ready = pr(7, { checksState: "passing", mergeability: "mergeable" });
    const work = (id: string, updatedAt: string, overrides: Partial<EnvironmentThreadShell>) =>
      thread(id, ["bot-work:sprint"], { updatedAt, ...overrides });
    const asks = work("asks", "2026-11-29T10:00:00.000Z", needsYou);
    const asksNewer = work("asks-newer", "2026-11-29T11:00:00.000Z", needsYou);
    const runs = work("runs", "2026-11-29T11:30:00.000Z", working);
    const mergeable = work("mergeable", "2026-11-29T09:00:00.000Z", { ...completed, ...ready });
    const failing = work("failing", "2026-11-29T09:30:00.000Z", {
      ...working,
      ...pr(8, { checksState: "failing" }),
    });
    const finished = work("finished", "2026-11-29T11:45:00.000Z", completed);
    const branches = (threads: ReadonlyArray<EnvironmentThreadShell>) => {
      const row = hostRow(threads, "sprint");
      return [row?.tree.branches.map((branch) => branch.thread.id), row?.tree.more];
    };

    // Needs you first, newest first; the rest of its counted children are "+N more".
    expect(branches([sprint, asks, runs, asksNewer, mergeable, finished])).toEqual([
      ["asks-newer", "asks", "mergeable"],
      2,
    ]);
    // Then a failing or ready PR, however long ago, ahead of newer work.
    expect(branches([sprint, runs, mergeable, failing, finished])).toEqual([
      ["failing", "mergeable", "runs"],
      1,
    ]);
    expect(branches([sprint, runs, finished])).toEqual([["runs", "finished"], 0]);
    expect(branches([sprint, finished])).toEqual([["finished"], 0]);

    const row = hostRow(
      [
        coordinator,
        delegated("failing", "coordinator", { ...working, ...pr(8, { checksState: "failing" }) }),
        delegated("ready", "coordinator", { ...completed, ...ready }),
        delegated("runs", "coordinator", working),
      ],
      "coordinator",
    );
    expect(row?.tree.branches).toHaveLength(2);
    expect(row?.tree.more).toBe(1);
    expect([row?.pullRequest?.number, row?.morePullRequests]).toEqual([8, 1]);
    expect(hostRow([sprint, failing], "sprint")?.pullRequest).toBeNull();
  });
});
