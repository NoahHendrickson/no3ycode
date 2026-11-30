import type { ThreadPullRequestLink } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { threadOwnedPullRequests, threadPullRequestStage } from "./forkThreadRowLiveState.ts";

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

const link = (
  number: number,
  source: string,
  fields: { readonly headBranch?: string; readonly stack?: string } = {},
) =>
  ({
    host: "github.com",
    repository: "acme/app",
    number,
    url: `https://github.com/acme/app/pull/${number}`,
    source,
    linkedAt: "2026-11-29T00:00:00.000Z",
    snapshot:
      fields.headBranch === undefined
        ? null
        : { state: "open", title: "PR", isDraft: false, headBranch: fields.headBranch },
    stack: fields.stack === undefined ? null : { id: fields.stack, layers: [] },
  }) as unknown as ThreadPullRequestLink;

const owned = (branch: string | null, pullRequests: ReadonlyArray<ThreadPullRequestLink>) =>
  threadOwnedPullRequests({ branch, pullRequests }).map((pr) => pr.number);

describe("threadOwnedPullRequests", () => {
  it("owns the PRs it opened or the owner linked, not the ones it watches", () => {
    expect(
      owned("t3/mine", [
        link(1, "created"),
        link(2, "manual"),
        link(3, "agent", { headBranch: "t3/theirs" }),
        link(4, "agent"),
      ]),
    ).toEqual([1, 2]);
  });

  it("owns a PR on its own branch however it was linked", () => {
    expect(owned("t3/mine", [link(5, "agent", { headBranch: "t3/mine" })])).toEqual([5]);
    expect(owned(null, [link(5, "agent", { headBranch: "t3/mine" })])).toEqual([]);
  });

  it("owns the rest of a stack it owns a layer of", () => {
    expect(
      owned("t3/mine", [
        link(6, "created", { stack: "s1" }),
        link(7, "stack", { headBranch: "t3/layer-2", stack: "s1" }),
        link(8, "stack", { headBranch: "t3/other", stack: "s2" }),
        link(9, "agent", { headBranch: "t3/other", stack: "s2" }),
      ]),
    ).toEqual([6, 7]);
  });
});
