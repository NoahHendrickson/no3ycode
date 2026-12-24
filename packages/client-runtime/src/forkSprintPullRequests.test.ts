import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { FORK_BOT_WORK_TAG_PREFIX } from "@t3tools/shared/forkBotTags";
import { describe, expect, it } from "vite-plus/test";

import { sprintPullRequests } from "./forkSprintPullRequests.ts";
import type { EnvironmentThreadShell } from "./state/models.ts";

/** A thread with just what the PR list reads: a bot's work, listed, with its PR links. */
function work(
  id: string,
  owner: string,
  updatedAt: string,
  links: ReadonlyArray<{
    number: number;
    snapshot: object | null;
    source?: string;
    watch?: object;
  }>,
) {
  return {
    id: ThreadId.make(id),
    environmentId: EnvironmentId.make("environment-test"),
    archivedAt: null,
    updatedAt,
    lineage: { parentThreadId: null, relationshipToParent: null },
    source: { tags: [`${FORK_BOT_WORK_TAG_PREFIX}${owner}`] },
    linkedPullRequest: null,
    branchPullRequest: null,
    branch: null,
    pullRequests: links.map(({ number, snapshot, source = "created", watch }) => ({
      host: "github.com",
      repository: "o/r",
      number,
      url: `https://github.com/o/r/pull/${number}`,
      source,
      watch,
      stack: null,
      snapshot: snapshot === null ? null : { title: `PR ${number}`, ...snapshot },
    })),
  } as unknown as EnvironmentThreadShell;
}

describe("sprintPullRequests", () => {
  const sprint = { environmentId: "environment-test", threadId: "sprint" };
  const open = { state: "open", isDraft: false };

  it("lists the sprint's threads' PRs once each, what needs the owner first", () => {
    const threads = [
      work("older", "sprint", "2026-11-01T00:00:00.000Z", [
        { number: 1, snapshot: { state: "merged", isDraft: false } },
        { number: 2, snapshot: { ...open, checksState: "pending" } },
      ]),
      work("newer", "sprint", "2026-11-02T00:00:00.000Z", [
        { number: 3, snapshot: { ...open, checksState: "failing" } },
        { number: 2, snapshot: { ...open, checksState: "pending" } },
        { number: 4, snapshot: null },
      ]),
      work("someone-else", "other-bot", "2026-11-03T00:00:00.000Z", [
        { number: 9, snapshot: { ...open, checksState: "failing" } },
      ]),
    ];
    expect(
      sprintPullRequests(threads, sprint).map((row) => [row.number, row.stage, row.thread.id]),
    ).toEqual([
      [3, "checks-failing", "newer"],
      [2, "checks-running", "newer"],
      [4, null, "newer"],
      [1, "merged", "older"],
    ]);
  });

  it("adds a thread's attached or branch PR, and lists one PR once however it is written", () => {
    const attached = {
      ...work("attached", "sprint", "2026-11-03T00:00:00.000Z", []),
      linkedPullRequest: {
        projectId: "p",
        repository: "o/r",
        number: 6,
        url: "https://github.com/o/r/pull/6",
      },
    };
    const deepLink = {
      ...work("deep-link", "sprint", "2026-11-04T00:00:00.000Z", []),
      branchPullRequest: {
        projectId: "p",
        repository: "o/r",
        number: 3,
        url: "https://github.com/o/r/pull/3/files",
      },
    };
    const linked = work("linked", "sprint", "2026-11-02T00:00:00.000Z", [
      { number: 3, snapshot: { ...open, checksState: "failing" } },
    ]);
    expect(
      sprintPullRequests([attached, deepLink, linked] as never, sprint).map((row) => [
        row.number,
        row.thread.id,
      ]),
    ).toEqual([
      [3, "deep-link"],
      [6, "attached"],
    ]);
  });

  it("keeps the newest reference but takes the snapshot and merge watch from its owner", () => {
    const owner = work("owner", "sprint", "2026-11-01", [
      { number: 1, snapshot: open, watch: { until: "merged" } },
      { number: 2, snapshot: open, watch: {} },
      { number: 3, snapshot: open, source: "agent", watch: { until: "merged" } },
    ]);
    const reference = work("reference", "sprint", "2026-11-02", [
      { number: 1, snapshot: null, source: "agent" },
    ]);
    expect(sprintPullRequests([owner, reference], sprint)).toMatchObject([
      { number: 1, thread: { id: "reference" }, snapshot: open, watchingUntilMerge: true },
      { number: 2, watchingUntilMerge: false },
      { number: 3, watchingUntilMerge: false },
    ]);
  });

  it("leaves out archived threads, as the Threads tab does", () => {
    const archived = {
      ...work("done", "sprint", "2026-11-01T00:00:00.000Z", [{ number: 5, snapshot: null }]),
      archivedAt: "2026-11-02T00:00:00.000Z",
    };
    expect(sprintPullRequests([archived], sprint)).toEqual([]);
  });
});
