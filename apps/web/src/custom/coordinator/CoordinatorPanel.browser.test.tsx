import { createMemoryHistory } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import type { ProjectWriteFileInput, ProjectReadFileInput } from "@t3tools/contracts/project";
import * as Effect from "effect/Effect";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { FORK_COORDINATOR_TAG } from "@t3tools/shared/forkBotTags";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { AppRoot } from "~/AppRoot";
// The thread route loads ChatView lazily; importing it here keeps its first transform out of the test's timeout.
import "~/components/ChatView";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import { getRouter } from "~/router";
import {
  ENVIRONMENT_ID,
  answerRpc,
  hasThreadSubscription,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../../../test/fakeEnvironment";
import { render } from "../../../test/render";

// The socket is the only fake layer; see test/appScenarios.renders.tsx.
vi.mock(
  "../../../../../packages/client-runtime/src/connection/driver.ts",
  async (importOriginal) => {
    const [actual, { fakeDriver }, Layer] = await Promise.all([
      importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
      import("../../../test/fakeEnvironment"),
      import("effect/Layer"),
    ]);
    return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
  },
);

it("opens helpers beside the coordinator, loads previous runs and saves only explicit memory edits", async () => {
  const coordinator = { ...threadWithHistory("coordinator", 1), tags: [FORK_COORDINATOR_TAG] };
  // Settled and idle, so the shell leaves it out and only the coordinator's family read has it.
  const finished = {
    ...threadWithHistory("finished-child", 1),
    providerSubagentOf: coordinator.id,
    olderSettled: true as const,
  };
  const helper = threadWithHistory("live-helper", 1);
  const active = {
    ...helper,
    providerSubagentOf: coordinator.id,
    runs: helper.runs.map((run) => ({ ...run, status: "running" as const, completedAt: null })),
  };
  const background = {
    ...threadWithHistory("background", 1),
    tags: [FORK_COORDINATOR_TAG],
    runningSubagentCount: 1,
  };
  const otherHelper = threadWithHistory("other-helper", 1);
  const otherActive = {
    ...otherHelper,
    providerSubagentOf: background.id,
    runs: otherHelper.runs.map((run) => ({
      ...run,
      status: "running" as const,
      completedAt: null,
    })),
  };
  await page.viewport(1400, 900);
  const scratchId = ProjectId.make("scratch");
  using _environment = installFakeEnvironment(
    [coordinator, finished, active, background, otherActive],
    {
      extraProjects: [{ id: scratchId, title: "scratch" }],
      scratchWorkspaceRoot: "/workspace/scratch",
    },
  );
  let note: string | undefined;
  using _scratch = answerRpc(WS_METHODS.projectsEnsureScratch, () =>
    Effect.succeed({ projectId: scratchId }),
  );
  using _read = answerRpc(WS_METHODS.projectsReadFile, (input: ProjectReadFileInput) =>
    Effect.succeed({
      relativePath: input.relativePath,
      contents: note ?? "",
      exists: note !== undefined,
      byteLength: note?.length ?? 0,
      truncated: false,
    }),
  );
  using _write = answerRpc(WS_METHODS.projectsWriteFile, (input: ProjectWriteFileInput) => {
    expect(input.cwd).toBe("/workspace/scratch");
    expect(input.relativePath).toBe("coordinators/thread-coordinator/MEMORY.md");
    note = input.contents;
    return Effect.succeed({ relativePath: input.relativePath });
  });
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  const coordinatorRef = scopeThreadRef(ENVIRONMENT_ID, coordinator.id);
  const router = getRouter(
    createMemoryHistory({ initialEntries: [`/${ENVIRONMENT_ID}/${coordinator.id}`] }),
  );
  await router.load();
  await using screen = await render(<AppRoot router={router} />, {
    // AppRoot brings its own router.
    router: false,
  });
  const toggle = screen.getByTestId("coordinator-subagents");
  await expect.element(toggle).toBeVisible();
  await expect.element(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  const panel = screen.getByTestId("thread-subagents-panel");
  await expect.element(panel.getByText(finished.title)).toBeVisible();
  await expect.element(panel.getByText("Previous")).toBeVisible();
  await expect.element(panel.getByText("Active", { exact: true })).toBeVisible();
  const surfaces = () =>
    selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, coordinatorRef).surfaces;
  expect(surfaces().some((surface) => surface.kind === "subagents")).toBe(false);
  await expect.element(panel.getByText("GPT-5.4 · Render scenarios").first()).toBeVisible();
  const sidebar = document.querySelector("[data-fork-coordinators-row]")!;
  expect(sidebar.querySelector("[data-fork-sprint-tile]")).not.toBeNull();
  const helpers = Array.from(
    sidebar.querySelectorAll<HTMLElement>("[data-fork-active-subagent] button"),
  );
  expect(helpers.map((button) => button.title).sort()).toEqual(
    [active.title, otherActive.title].sort(),
  );
  expect(hasThreadSubscription(coordinator.id)).toBe(true);
  expect(hasThreadSubscription(background.id)).toBe(false);
  const agent = helpers.find((button) => button.title === active.title)!;
  await toggle.click();
  await expect.element(toggle).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Toggle thread details panel" }).click();
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  const editor = page.getByRole("textbox", { name: /MEMORY.md/ });
  await expect.element(editor).not.toHaveAttribute("readonly");
  expect(note).toBeUndefined();
  await editor.fill("Prefer the Mac");
  const save = page.getByRole("button", { name: "Save", exact: true });
  await save.click();
  await expect.poll(() => note).toBe("Prefer the Mac");
  await editor.fill("");
  await save.click();
  await expect.poll(() => note).toBe("");
  await page.getByRole("button", { name: "Toggle thread details panel" }).click();
  await page.elementLocator(agent).click();
  await expect.poll(() => document.querySelector("[data-side-chat-pane]")).not.toBeNull();
  expect(router.state.location.pathname).toContain(coordinatorRef.threadId);
});
