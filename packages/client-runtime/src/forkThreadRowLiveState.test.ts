import { describe, expect, it } from "vite-plus/test";

import type {
  OrchestrationV2PendingBackgroundTask,
  ThreadPullRequestLink,
} from "@t3tools/contracts";

import { threadPullRequestStage, threadRowLiveState } from "./forkThreadRowLiveState.ts";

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
