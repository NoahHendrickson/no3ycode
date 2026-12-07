import type { SprintPullRequest } from "@t3tools/client-runtime/fork-sprint-pull-requests";
import { describe, expect, it } from "vite-plus/test";

import {
  sprintPullRequestAreas,
  sprintPullRequestSections,
  sprintPullRequestTitle,
} from "./sprintPullRequestList";

const NOW = new Date(2026, 11, 7, 12).getTime();
const at = (month: number, day: number, hour = 9, year = 2026) =>
  new Date(year, month - 1, day, hour).toISOString();

function pullRequest(
  number: number,
  title: string | null,
  stage: SprintPullRequest["stage"],
  snapshot: object = {},
  threadTitle = `Thread ${number}`,
) {
  return {
    number,
    url: `https://github.com/o/r/pull/${number}`,
    title,
    stage,
    snapshot,
    thread: { title: threadTitle, updatedAt: at(12, 7) },
  } as unknown as SprintPullRequest;
}

const ROWS = [
  pullRequest(9, "feat(web): the picker finds a model", "checks-failing"),
  pullRequest(8, "fix(mobile): no blank frame", "ready"),
  pullRequest(1, "feat(web): old", "merged", { mergedAt: at(12, 1, 8, 2025) }),
  pullRequest(2, "fix(web,mobile): earlier today", "merged", { mergedAt: at(12, 7, 1) }, "Cart"),
  pullRequest(3, "feat(web): later today", "merged", { mergedAt: at(12, 7, 11) }),
  pullRequest(4, "Try a serif", "closed", { mergedAt: null, closedAt: at(12, 6, 23) }),
  pullRequest(5, "fix(server): last week", "merged", { mergedAt: at(11, 30) }),
  pullRequest(6, "fix(web): this week", "merged", { mergedAt: at(12, 3) }),
];
const ALL = { query: "", statuses: [], areas: [] } as const;
const shape = (filter: Partial<Parameters<typeof sprintPullRequestSections>[1]>) =>
  sprintPullRequestSections(ROWS, { ...ALL, ...filter }, NOW).map((section) => [
    section.label,
    section.rows.map((row) => row.number),
  ]);

describe("sprintPullRequestSections", () => {
  it("keeps open ones in order, then the finished by the day they finished, newest first", () => {
    expect(shape({})).toEqual([
      ["Open", [9, 8]],
      ["Today", [3, 2]],
      ["Yesterday", [4]],
      ["Thursday", [6]],
      ["Nov 30", [5]],
      ["Dec 1, 2025", [1]],
    ]);
  });

  it("narrows by status, area and every searched word, the thread's name included", () => {
    expect(shape({ statuses: ["open", "closed"] })).toEqual([
      ["Open", [9, 8]],
      ["Yesterday", [4]],
    ]);
    expect(shape({ areas: ["mobile"] })).toEqual([
      ["Open", [8]],
      ["Today", [2]],
    ]);
    expect(shape({ query: "cart today" })).toEqual([["Today", [2]]]);
    expect(shape({ query: "#9" })).toEqual([["Open", [9]]]);
    expect(shape({ query: "serif", areas: ["web"] })).toEqual([]);
  });
});

it("offers the most common areas, and a picked one that has no PRs left", () => {
  expect(sprintPullRequestAreas(ROWS, ["desktop"])).toEqual(["web", "mobile", "server", "desktop"]);
});

it.each([
  ["feat(web): dragging a thread makes room", "Dragging a thread makes room"],
  ["feat!: no3y gets a logo", "no3y gets a logo"],
  ["fix(mobile): iOS header keys", "iOS header keys"],
  ["fix: package.json loads", "package.json loads"],
  ["Revert: fix", "Fix"],
  ["plain title", "plain title"],
  ["fix(web):", "fix(web):"],
  [null, "Pull request #7"],
])("titles %s as %s", (title, shown) => {
  expect(sprintPullRequestTitle(pullRequest(7, title, null))).toBe(shown);
});
