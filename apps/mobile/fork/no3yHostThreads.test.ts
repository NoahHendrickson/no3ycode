import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { threadSearchMatchKey } from "@t3tools/client-runtime/state/thread-search";
import { EnvironmentId, ProjectId, ProviderInstanceId, RunId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadShellFixture } from "../src/test-fixtures";
import { listNo3yBots } from "./forkBots";
import { createSidebarV2CompletedHoldTracker } from "./forkStatusGrouping";
import { buildNo3yStatusGroupedList } from "./mobileStatusGrouping";
import { buildNo3yHostSections } from "./no3yHostThreads";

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

function sections(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  options: Partial<Parameters<typeof buildNo3yHostSections>[0]> = {},
) {
  return buildNo3yHostSections({
    threads,
    environmentId: null,
    projectKeys: null,
    searchQuery: "",
    matchedThreadKeys: new Set(),
    statusFilter: "all",
    now: NOW,
    ...options,
  });
}

function groupedIds(threads: ReadonlyArray<EnvironmentThreadShell>) {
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
  }).items.flatMap((item) => (item.type === "no3y-thread" ? [item.item.thread.id] : []));
}

describe("Sprints and Coordinators sections", () => {
  const petal = thread("petal", ["bot", "mascot:Heart"]);
  const sprint = thread("sprint", ["bot", "sprint"], { title: "no3y code" });
  const coordinator = thread("coordinator", ["coordinator"], { title: "Push audit" });
  const plain = thread("plain");

  it("lists a sprint and a coordinator in their sections and nowhere else", () => {
    const threads = [petal, sprint, coordinator, plain];
    const result = sections(threads);
    expect(result.sprints.map((row) => row.thread.id)).toEqual(["sprint"]);
    expect(result.coordinators.map((row) => row.thread.id)).toEqual(["coordinator"]);
    // A Petal stays in the grid; the sprint leaves it.
    expect(listNo3yBots(threads).map((bot) => bot.id)).toEqual(["petal"]);
    // The status groups keep the plain thread only.
    expect(groupedIds(threads)).toEqual(["plain"]);
  });

  it("keeps both out of search results, and narrows the sections by the search instead", () => {
    const grouped = buildNo3yStatusGroupedList({
      threads: [coordinator, plain],
      pendingTasks: [],
      environmentId: null,
      projectRefs: null,
      searchQuery: "push",
      statusFilter: "all",
      sortOrder: "status",
      collapsedSections: new Set(),
      snoozedShelfExpanded: true,
      settledShelfExpanded: true,
      settledLimit: 50,
      now: NOW,
      openThreadKey: null,
      holds: createSidebarV2CompletedHoldTracker(),
    });
    expect(grouped.items).toEqual([]);
    expect(sections([sprint, coordinator], { searchQuery: "push" }).coordinators).toHaveLength(1);
    expect(sections([sprint, coordinator], { searchQuery: "push" }).sprints).toHaveLength(0);
    const matched = new Set([threadSearchMatchKey({ environmentId: ENV, threadId: sprint.id })]);
    expect(
      sections([sprint], { searchQuery: "in a message", matchedThreadKeys: matched }).sprints,
    ).toHaveLength(1);
  });

  it("follows the environment and project filters, and hides under a status filter", () => {
    const elsewhere = thread("elsewhere", ["bot", "sprint"], { environmentId: OTHER_ENV });
    expect(
      sections([sprint, elsewhere], { environmentId: OTHER_ENV }).sprints.map((r) => r.thread.id),
    ).toEqual(["elsewhere"]);
    expect(sections([sprint], { projectKeys: new Set(["env-1:other"]) }).sprints).toEqual([]);
    expect(sections([sprint, coordinator], { statusFilter: "input" })).toEqual({
      sprints: [],
      coordinators: [],
    });
  });

  it("lists archived hosts nowhere, and orders each section oldest first", () => {
    const newer = thread("newer", ["bot", "sprint"], { createdAt: "2026-11-29T11:00:00.000Z" });
    const archived = thread("archived", ["bot", "sprint"], { archivedAt: NOW });
    expect(sections([newer, archived, sprint]).sprints.map((row) => row.thread.id)).toEqual([
      "sprint",
      "newer",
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
    expect(sections(threads).sprints[0]?.counts).toEqual({
      needsYou: 2,
      working: 2,
      completed: 1,
    });
  });

  it("counts a coordinator's delegated children, and nothing for a host without any", () => {
    const threads = [
      coordinator,
      sprint,
      delegated("a", "coordinator", needsYou),
      delegated("b", "coordinator", completed),
      delegated("c", "coordinator", completed),
    ];
    const result = sections(threads);
    expect(result.coordinators[0]?.counts).toEqual({ needsYou: 1, working: 0, completed: 2 });
    expect(result.sprints[0]?.counts).toEqual({ needsYou: 0, working: 0, completed: 0 });
  });
});
