import { EnvironmentId, type ThreadPullRequestLink } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import { AppAtomRegistryProvider } from "../rpc/atomRegistry";
import { makeThreadFixture } from "../test-fixtures";
import { ThreadRowLeadingStatus } from "./ThreadStatusIndicators";

const environmentId = EnvironmentId.make("environment-test");

vi.mock(import("../state/entities"), async (original) => ({
  ...(await original()),
  useProject: () => null,
  useServerConfigs: (() =>
    new Map([
      [environmentId, { environment: { capabilities: { threadPullRequests: true } } }],
    ])) as never,
}));

it("updates palette PR status from linked snapshots without a legacy link or branch PR", async () => {
  const link: ThreadPullRequestLink = {
    host: "github.com",
    repository: "example/repo",
    number: 7,
    url: "https://github.com/example/repo/pull/7",
    source: "manual",
    linkedAt: "2026-01-01T00:00:00Z",
    stack: null,
    snapshot: {
      state: "merged",
      title: "Linked change",
      headBranch: "deleted-branch",
      baseBranch: "main",
      isDraft: false,
      updatedAt: null,
      syncedAt: "2026-01-03T00:00:00Z",
    },
  };
  const row = (pullRequest: ThreadPullRequestLink) => (
    <AppAtomRegistryProvider>
      <ThreadRowLeadingStatus
        thread={makeThreadFixture({
          environmentId,
          linkedPullRequest: null,
          branchPullRequest: null,
          pullRequests: [pullRequest],
        })}
      />
    </AppAtomRegistryProvider>
  );
  await using screen = await render(row(link));
  await expect.element(screen.getByLabelText("PR #7 - Merged: Linked change")).toBeVisible();
  await expect.element(screen.getByLabelText("PR #7, status pending")).not.toBeInTheDocument();

  /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
  const open = { ...link.snapshot!, state: "open" as const };
  await screen.rerender(row({ ...link, snapshot: { ...open, autoMergeEnabled: true } }));
  await expect
    .element(screen.getByLabelText("PR #7 - Open · Auto-merge enabled: Linked change"))
    .toBeVisible();
  const bolt = () => screen.container.querySelector("[data-fork-pr-auto-merge]");
  expect(bolt()).not.toBeNull();
  await screen.rerender(row({ ...link, snapshot: open }));
  expect(bolt()).toBeNull();
  const watch = {
    startedAt: link.linkedAt,
    headSha: null,
    failedChecks: [],
    passedChecks: [],
    passed: false,
    remarksThrough: link.linkedAt,
    remarkIds: [],
    conflicting: false,
    wakes: 0,
  };
  await screen.rerender(row({ ...link, snapshot: open, watch: { ...watch, until: "merged" } }));
  expect(bolt()).not.toBeNull();
  await screen.rerender(row({ ...link, snapshot: open, watch }));
  expect(bolt()).toBeNull();
  await expect.element(screen.getByLabelText("PR #7 - Open: Linked change")).toBeVisible();
  /* fork:end fork-thread-machine */

  await screen.rerender(row({ ...link, snapshot: null }));
  await expect.element(screen.getByLabelText("PR #7, status pending")).toBeVisible();
  await expect
    .element(screen.getByLabelText("PR #7 - Merged: Linked change"))
    .not.toBeInTheDocument();

  await screen.rerender(
    row({ ...link, snapshot: { ...link.snapshot!, state: "open", isDraft: true } }),
  );
  await expect.element(screen.getByLabelText("PR #7 - Draft: Linked change")).toBeVisible();
  await expect.element(screen.getByLabelText("PR #7, status pending")).not.toBeInTheDocument();
});
