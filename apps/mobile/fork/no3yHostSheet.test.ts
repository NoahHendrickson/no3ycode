import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ProjectId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadShellFixture } from "../src/test-fixtures";
import {
  countNo3yHostNeedsYou,
  filterNo3yHostThreads,
  groupNo3yHostThreads,
  hostSectionFolded,
  toggleHostSection,
  no3yHostKind,
  no3yHostThreadsRoute,
  no3yHostRowActivity,
  NO3Y_HOST_STATUS_FILTERS,
} from "./no3yHostSheet";

const ENV_ID = EnvironmentId.make("env-1");
const OTHER_ENV = EnvironmentId.make("env-2");
const PROJECT_A = ProjectId.make("project-a");
const PROJECT_B = ProjectId.make("project-b");
const NOW = "2026-11-29T12:00:00.000Z";
const SPRINT = { environmentId: ENV_ID, threadId: ThreadId.make("sprint") };
const COORDINATOR = { environmentId: ENV_ID, threadId: ThreadId.make("coordinator") };

function makeThread(
  id: string,
  overrides: Partial<EnvironmentThreadShell> = {},
  tags: ReadonlyArray<string> = [],
): EnvironmentThreadShell {
  const thread = makeThreadShellFixture({
    environmentId: ENV_ID,
    id: ThreadId.make(id),
    projectId: PROJECT_A,
    title: `Thread ${id}`,
    createdAt: "2026-11-29T10:00:00.000Z",
    updatedAt: "2026-11-29T10:00:00.000Z",
    lastVisitedAt: "2026-11-29T10:05:00.000Z",
    latestUserMessageAt: "2026-11-29T10:00:00.000Z",
    latestUserAuthoredMessageAt: "2026-11-29T10:00:00.000Z",
    ...overrides,
  });
  return { ...thread, source: { ...thread.source, tags } as EnvironmentThreadShell["source"] };
}

const sprintWork = (id: string, overrides: Partial<EnvironmentThreadShell> = {}) =>
  makeThread(id, overrides, ["bot-work:sprint"]);

const delegated = (id: string, overrides: Partial<EnvironmentThreadShell> = {}) =>
  makeThread(id, {
    lineage: {
      rootThreadId: ThreadId.make("coordinator"),
      parentThreadId: ThreadId.make("coordinator"),
      relationshipToParent: "subagent",
    },
    ...overrides,
  } as Partial<EnvironmentThreadShell>);

const running = {
  runtime: {
    status: "running" as const,
    activeRunId: RunId.make("run"),
    providerInstanceId: ProviderInstanceId.make("claude"),
    providerName: null,
    lastError: null,
    updatedAt: NOW,
  },
};

const finishedUnread = {
  lastVisitedAt: "2026-11-29T10:00:00.000Z",
  latestRun: {
    runId: RunId.make("done"),
    status: "completed" as const,
    requestedAt: "2026-11-29T10:00:00.000Z",
    startedAt: "2026-11-29T10:01:00.000Z",
    completedAt: "2026-11-29T10:10:00.000Z",
    assistantMessageId: null,
  },
};

const groupKeys = (threads: ReadonlyArray<EnvironmentThreadShell>, host = SPRINT) =>
  groupNo3yHostThreads(threads, host, { now: NOW, sort: "activity" }).map((group) => [
    group.key,
    group.rows.map((row) => row.thread.id),
  ]);

describe("hostSectionFolded", () => {
  it("restores each section only for the same host and machine", () => {
    const saved = toggleHostSection([], SPRINT, "idle");
    expect(hostSectionFolded(saved, SPRINT, "settled")).toBe(true);
    const restored = toggleHostSection(saved, SPRINT, "settled");
    expect(hostSectionFolded(restored, SPRINT, "idle")).toBe(true);
    expect(hostSectionFolded(restored, SPRINT, "settled")).toBe(false);
    expect(hostSectionFolded(restored, COORDINATOR, "idle")).toBe(false);
    expect(hostSectionFolded(restored, { ...SPRINT, environmentId: OTHER_ENV }, "idle")).toBe(
      false,
    );
  });
});

describe("no3yHostKind", () => {
  it("routes projects to a page and coordinators to their sheet", () => {
    expect(no3yHostThreadsRoute("sprint")).toBe("No3yProjectThreads");
    expect(no3yHostThreadsRoute("coordinator")).toBe("No3yHostThreads");
  });

  it("keeps a coordinating member under its lead and its delegates under the member", () => {
    const member = makeThread("coordinator", {}, ["bot-work:sprint", "coordinator"]);
    const threads = [member, delegated("task")];
    expect(no3yHostKind(member)).toBe("coordinator");
    expect(groupKeys(threads)).toEqual([["idle", ["coordinator"]]]);
    expect(groupKeys(threads, COORDINATOR)).toEqual([["idle", ["task"]]]);
  });

  it("reads a sprint, a coordinator, and nothing for a `bot`-only or a plain thread", () => {
    expect(no3yHostKind(makeThread("s", {}, ["sprint", "bot"]))).toBe("sprint");
    expect(no3yHostKind(makeThread("c", {}, ["coordinator"]))).toBe("coordinator");
    expect(no3yHostKind(makeThread("p", {}, ["bot"]))).toBeNull();
    expect(no3yHostKind(makeThread("t"))).toBeNull();
    expect(
      no3yHostKind(makeThread("c", { archivedAt: "2026-11-29T11:00:00.000Z" }, ["coordinator"])),
    ).toBeNull();
    expect(
      no3yHostKind(makeThread("s", { archivedAt: "2026-11-29T11:00:00.000Z" }, ["sprint", "bot"])),
    ).toBeNull();
  });
});

describe("groupNo3yHostThreads", () => {
  it("puts an asking, a finished and a settled sprint child in their sections", () => {
    const asking = sprintWork("asking", { hasPendingUserInput: true });
    const ready = sprintWork("ready", finishedUnread);
    const settled = sprintWork("settled", {
      settledOverride: "settled",
      settledAt: "2026-11-29T11:00:00.000Z",
    });
    const working = sprintWork("working", running);
    const idle = sprintWork("idle");
    expect(groupKeys([settled, idle, working, ready, asking])).toEqual([
      ["input", ["asking"]],
      ["done", ["ready"]],
      ["working", ["working"]],
      ["idle", ["idle"]],
      ["settled", ["settled"]],
    ]);
  });

  it("keeps a settled child out of Ready to merge even when its own PR is ready", () => {
    const pr = (number: number) => ({
      host: "github.com",
      repository: "o/r",
      number,
      url: `https://github.com/o/r/pull/${number}`,
      source: "created" as const,
      linkedAt: NOW,
      snapshot: {
        state: "open",
        isDraft: false,
        checksState: "passing",
        mergeability: "mergeable",
      },
      stack: null,
    });
    const ready = sprintWork("ready", { ...finishedUnread, pullRequests: [pr(1)] } as never);
    const settled = sprintWork("settled", {
      settledOverride: "settled",
      settledAt: "2026-11-29T11:00:00.000Z",
      pullRequests: [pr(2)],
    } as never);
    const asking = sprintWork("asking", {
      hasPendingUserInput: true,
      pullRequests: [pr(3)],
    } as never);
    const working = sprintWork("working", { ...running, pullRequests: [pr(4)] } as never);
    expect(groupKeys([ready, settled, asking, working])).toEqual([
      ["input", ["asking"]],
      ["ready", ["ready"]],
      ["working", ["working"]],
      ["settled", ["settled"]],
    ]);
    expect(
      filterNo3yHostThreads(
        groupNo3yHostThreads([ready, asking], SPRINT, { now: NOW, sort: "activity" }),
        { query: "", status: "ready", projectId: null },
      ).map((group) => group.key),
    ).toEqual(["ready"]);
    // The Status filter lists the sections in their order, Settled left to its own fold.
    expect(NO3Y_HOST_STATUS_FILTERS.map((filter) => filter.id)).toEqual([
      "all",
      "input",
      "ready",
      "done",
      "working",
      "idle",
    ]);
  });

  it("keeps a settled child that asks again in Needs input", () => {
    const asking = sprintWork("asking", {
      settledOverride: "settled",
      hasPendingApprovals: true,
    });
    expect(groupKeys([asking])).toEqual([["input", ["asking"]]]);
  });

  it("lists only the host's own children, unarchived, in its environment", () => {
    const own = sprintWork("own");
    const otherBot = makeThread("other", {}, ["bot-work:someone-else"]);
    const archived = sprintWork("archived", { archivedAt: "2026-11-29T11:00:00.000Z" });
    const elsewhere = { ...sprintWork("elsewhere"), environmentId: OTHER_ENV };
    const plain = makeThread("plain");
    expect(groupKeys([own, otherBot, archived, elsewhere, plain])).toEqual([["idle", ["own"]]]);
  });

  it("lists a coordinator's live and idle delegated children", () => {
    const live = delegated("live", running);
    const idle = delegated("idle");
    expect(groupKeys([idle, live], COORDINATOR)).toEqual([
      ["working", ["live"]],
      ["idle", ["idle"]],
    ]);
  });

  it("orders rows by the chosen sort", () => {
    const older = sprintWork("b-older", {
      title: "Beta",
      createdAt: "2026-11-29T08:00:00.000Z",
      latestUserMessageAt: "2026-11-29T11:00:00.000Z",
    });
    const newer = sprintWork("a-newer", {
      title: "alpha",
      createdAt: "2026-11-29T09:00:00.000Z",
      latestUserMessageAt: "2026-11-29T10:00:00.000Z",
    });
    const order = (sort: "activity" | "newest" | "oldest" | "title") =>
      groupNo3yHostThreads([older, newer], SPRINT, { now: NOW, sort })[0]!.rows.map(
        (row) => row.thread.id,
      );
    expect(order("activity")).toEqual(["b-older", "a-newer"]);
    expect(order("newest")).toEqual(["a-newer", "b-older"]);
    expect(order("oldest")).toEqual(["b-older", "a-newer"]);
    expect(order("title")).toEqual(["a-newer", "b-older"]);
  });
});

describe("filterNo3yHostThreads", () => {
  const groups = groupNo3yHostThreads(
    [
      sprintWork("asking", { hasPendingUserInput: true, title: "Fix cart" }),
      sprintWork("idle", { title: "Docs", branch: "t3/cart-docs", projectId: PROJECT_B }),
      sprintWork("other", { title: "Release" }),
    ],
    SPRINT,
    { now: NOW, sort: "activity" },
  );

  it("keeps every section when nothing narrows it", () => {
    expect(filterNo3yHostThreads(groups, { query: "", status: "all", projectId: null })).toBe(
      groups,
    );
  });

  it("matches a title or a branch and drops sections left empty", () => {
    const found = filterNo3yHostThreads(groups, { query: "CART", status: "all", projectId: null });
    expect(found.map((group) => group.rows.map((row) => row.thread.id))).toEqual([
      ["asking"],
      ["idle"],
    ]);
  });

  it("narrows to one status and one project", () => {
    expect(
      filterNo3yHostThreads(groups, { query: "", status: "input", projectId: null }).map(
        (group) => group.key,
      ),
    ).toEqual(["input"]);
    expect(
      filterNo3yHostThreads(groups, {
        query: "",
        status: "all",
        projectId: `${ENV_ID}:${PROJECT_B}`,
      }).flatMap((group) => group.rows.map((row) => row.thread.id)),
    ).toEqual(["idle"]);
  });
});

describe("countNo3yHostNeedsYou", () => {
  it("counts the children in Needs input, a settled asker included", () => {
    const threads = [
      sprintWork("question", { hasPendingUserInput: true }),
      sprintWork("approval", { hasPendingApprovals: true, settledOverride: "settled" }),
      sprintWork("working", running),
      sprintWork("done", finishedUnread),
      makeThread("plain", { hasPendingUserInput: true }),
    ];
    expect(countNo3yHostNeedsYou(threads, SPRINT)).toBe(2);
  });
});

describe("no3yHostRowActivity", () => {
  it("names nothing for a thread at rest with no background work", () => {
    expect(no3yHostRowActivity(sprintWork("idle"), null)).toBeNull();
  });

  it("names the same thinking word for a working thread until its next prompt", () => {
    const thread = sprintWork("working", running);
    const word = no3yHostRowActivity(thread, "working");
    expect(word).toEqual(expect.any(String));
    expect(no3yHostRowActivity(thread, "working")).toBe(word);
  });
});
