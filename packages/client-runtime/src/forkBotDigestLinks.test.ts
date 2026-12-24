import type { EnvironmentThreadShell } from "./state/models.ts";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { botThreadRowPullRequests } from "./forkBotDigestLinks.ts";

const environmentId = EnvironmentId.make("env-1");
const SNAPSHOT = { state: "open", title: "Fix billing", isDraft: true };

function shell(id: string, fields: Partial<EnvironmentThreadShell>): EnvironmentThreadShell {
  return {
    id,
    environmentId,
    pullRequests: [],
    branch: null,
    branchPullRequest: null,
    ...fields,
  } as unknown as EnvironmentThreadShell;
}

describe("botThreadRowPullRequests", () => {
  const pr = (number: number, state: string, mergedAt: string | null = null) => ({
    url: `https://github.com/acme/app/pull/${number}`,
    number,
    host: "github.com",
    repository: "acme/app",
    linkedAt: "2026-11-01T00:00:00.000Z",
    source: "manual",
    stack: null,
    snapshot: { ...SNAPSHOT, isDraft: false, state, mergedAt, updatedAt: mergedAt },
  });

  it("lists the current open one, then the merged ones newest merge first, leaving closed and dismissed out", () => {
    const thread = shell("thread-1", {
      pullRequests: [
        pr(560, "merged", "2026-11-20T00:00:00.000Z"),
        pr(564, "open"),
        pr(562, "merged", "2026-11-27T00:00:00.000Z"),
        pr(563, "closed"),
        { ...pr(561, "merged", "2026-11-26T00:00:00.000Z"), source: "stack-dismissed" },
      ],
    } as unknown as Partial<EnvironmentThreadShell>);
    expect(botThreadRowPullRequests(thread).map((link) => link.number)).toEqual([564, 562, 560]);
  });

  it("falls back to the pull request attached to the thread, then its branch's", () => {
    const attached = {
      projectId: "p",
      repository: "acme/app",
      number: 70,
      url: "https://github.com/acme/app/pull/70",
    };
    const branch = { ...attached, number: 71, url: "https://github.com/acme/app/pull/71" };
    const thread = (fields: object) =>
      shell("thread-1", fields as unknown as Partial<EnvironmentThreadShell>);
    const first = (fields: object) => botThreadRowPullRequests(thread(fields))[0]?.number;
    expect(first({ linkedPullRequest: attached, branchPullRequest: branch })).toBe(70);
    expect(first({ linkedPullRequest: null, branchPullRequest: branch })).toBe(71);
    expect(first({ pullRequests: [pr(564, "open")], linkedPullRequest: attached })).toBe(564);
  });

  it("lists the merged one the row already shows once when none is open", () => {
    const thread = shell("thread-1", {
      pullRequests: [
        pr(560, "merged", "2026-11-20T00:00:00.000Z"),
        pr(562, "merged", "2026-11-27T00:00:00.000Z"),
      ],
    } as unknown as Partial<EnvironmentThreadShell>);
    expect(botThreadRowPullRequests(thread).map((link) => link.number)).toEqual([562, 560]);
  });

  it("leaves out the PRs it only watches, open or merged", () => {
    const watched = (number: number, state: string, mergedAt: string | null = null) => ({
      ...pr(number, state, mergedAt),
      source: "agent",
      snapshot: { ...pr(number, state, mergedAt).snapshot, headBranch: "t3/petal-removal" },
    });
    const thread = shell("thread-1", {
      branch: "t3/fable-review",
      pullRequests: [
        pr(621, "merged", "2026-11-29T10:00:00.000Z"),
        watched(613, "open"),
        watched(600, "merged", "2026-11-29T11:00:00.000Z"),
      ],
    } as unknown as Partial<EnvironmentThreadShell>);
    expect(botThreadRowPullRequests(thread).map((link) => link.number)).toEqual([621]);
  });
});
