import { describe, expect, it } from "vite-plus/test";

import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts/orchestrationV2";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";

import {
  threadPullRequestStage,
  threadRowLiveState,
  threadRowMergedPullRequest,
} from "./forkThreadRowLiveState.ts";

describe("threadPullRequestStage", () => {
  const open = { state: "open", isDraft: false } as const;
  it.each([
    ["nothing synced yet", null, null],
    ["a draft, whatever its checks", { ...open, isDraft: true, checksState: "failing" }, "draft"],
    ["failing checks", { ...open, checksState: "failing" }, "checks-failing"],
    ["running checks", { ...open, checksState: "pending" }, "checks-running"],
    ["a mergeable PR", { ...open, checksState: "passing", mergeability: "mergeable" }, "ready"],
    [
      "changes requested",
      {
        ...open,
        checksState: "passing",
        mergeability: "mergeable",
        reviewDecision: "changes-requested",
      },
      null,
    ],
    ["a conflict", { ...open, checksState: "passing", mergeability: "conflicting" }, null],
    ["merged", { state: "merged", isDraft: false, checksState: "failing" }, "merged"],
    ["closed", { state: "closed", isDraft: false }, "closed"],
  ])("reads %s", (_name, snapshot, stage) => {
    expect(threadPullRequestStage(snapshot as never)).toBe(stage);
  });
});

describe("threadRowLiveState", () => {
  const ready = {
    url: "https://github.com/o/r/pull/1",
    number: 1,
    source: "created",
    stack: null,
    snapshot: { state: "open", isDraft: false, checksState: "passing", mergeability: "mergeable" },
  } as ThreadPullRequestLink;
  const thread = (tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>) => ({
    pullRequests: [ready],
    branch: null,
    pendingBackgroundTasks: tasks,
    runtime: { status: "idle" },
  });
  const settled = { settled: true, waiting: false };

  it("is idle only once background work that could change the PR is done", () => {
    expect(threadRowLiveState(thread([]), settled)).toMatchObject({ idle: true, ready });
    const tests = { taskId: "t", kind: "command", description: "vp test run" };
    expect(
      threadRowLiveState(thread([tests as OrchestrationV2PendingBackgroundTask]), settled),
    ).toMatchObject({ idle: false, ready: null });
  });
});

describe("threadRowMergedPullRequest", () => {
  const link = (number: number, source: ThreadPullRequestLink["source"], state: string) =>
    ({
      host: "github.com",
      repository: "o/r",
      url: `https://github.com/o/r/pull/${number}`,
      number,
      source,
      linkedAt: "2026-12-06T00:00:00.000Z",
      stack: null,
      snapshot: { state, title: "PR", isDraft: false, headBranch: `t3/other-${number}` },
    }) as unknown as ThreadPullRequestLink;

  it("is the thread's own current PR once merged, never one it only watches", () => {
    const own = link(1, "created", "merged");
    expect(threadRowMergedPullRequest({ pullRequests: [own], branch: null })).toBe(own);
    expect(
      threadRowMergedPullRequest({ pullRequests: [link(2, "agent", "merged")], branch: null }),
    ).toBeNull();
    expect(
      threadRowMergedPullRequest({ pullRequests: [link(3, "created", "open")], branch: null }),
    ).toBeNull();
  });
});
