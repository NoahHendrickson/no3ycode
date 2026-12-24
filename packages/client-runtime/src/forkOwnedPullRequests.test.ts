import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import { describe, expect, it } from "vite-plus/test";

import { threadOwnedPullRequests } from "./forkOwnedPullRequests.ts";

const link = (
  number: number,
  source: string,
  fields: {
    readonly headBranch?: string;
    readonly stack?: string;
    readonly repository?: string;
  } = {},
) =>
  ({
    host: "github.com",
    repository: fields.repository ?? "acme/app",
    number,
    url: `https://github.com/${fields.repository ?? "acme/app"}/pull/${number}`,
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
        // The same stack id in another repository is another stack.
        link(10, "stack", { headBranch: "t3/other", stack: "s1", repository: "acme/other" }),
      ]),
    ).toEqual([6, 7]);
  });
});
