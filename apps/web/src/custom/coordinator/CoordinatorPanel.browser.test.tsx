import { createMemoryHistory } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { FORK_COORDINATOR_TAG } from "@t3tools/shared/forkBotTags";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { AppRoot } from "~/AppRoot";
// The thread route loads ChatView lazily; importing it here keeps its first transform out of the test's timeout.
import "~/components/ChatView";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import {
  ENVIRONMENT_ID,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../../../test/fakeEnvironment";
import { render } from "../../../test/render";
import {
  BOT_THREADS_COMPACT_CARDS_STORAGE_KEY,
  BOT_THREADS_DETAILED_CARDS_STORAGE_KEY,
} from "../bots/botThreadsCardLayout";
import { closeBotThreadsPanel, openBotThreadsPanel } from "../bots/botThreadsPanelStore";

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

vi.mock(import("~/rpc/requestLatencyState"), async (original) => ({
  ...(await original()),
  trackRpcRequestSent: () => {},
}));

it("lists a finished child the shell snapshot leaves out", async () => {
  const coordinator = { ...threadWithHistory("coordinator", 1), tags: [FORK_COORDINATOR_TAG] };
  // Settled and idle, so the shell leaves it out and only the coordinator's family read has it.
  const finished = {
    ...threadWithHistory("finished-child", 1),
    providerSubagentOf: coordinator.id,
    olderSettled: true as const,
  };
  await page.viewport(1400, 900);
  using _environment = installFakeEnvironment([coordinator, finished]);
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  const coordinatorRef = scopeThreadRef(ENVIRONMENT_ID, coordinator.id);
  openBotThreadsPanel(coordinatorRef);
  using _panel = { [Symbol.dispose]: () => closeBotThreadsPanel(coordinatorRef) };
  const router = getRouter(
    createMemoryHistory({ initialEntries: [`/${ENVIRONMENT_ID}/${coordinator.id}`] }),
  );
  await router.load();
  await using screen = await render(<AppRoot router={router} />, {
    // AppRoot brings its own router.
    router: false,
  });
  const row = screen.getByTestId("bot-threads-row").filter({ hasText: finished.title });
  await expect.element(row).toBeVisible();
  await expect.element(screen.getByTestId("bot-threads-group-settled")).toBeVisible();
});

it("draws its cards on one line from a section header's Compact cards", async () => {
  const coordinator = {
    ...threadWithHistory("compact-coordinator", 1),
    tags: [FORK_COORDINATOR_TAG],
  };
  const child = {
    ...threadWithHistory("compact-child", 1),
    providerSubagentOf: coordinator.id,
    olderSettled: true as const,
    // A PR, so the simple card has a second line for Compact cards to drop.
    pullRequests: [
      {
        host: "github.com",
        repository: "example/repo",
        number: 7,
        url: "https://github.com/example/repo/pull/7",
        source: "manual" as const,
        linkedAt: "2026-01-01T00:00:00Z",
        stack: null,
        snapshot: {
          state: "merged" as const,
          // oxlint-disable-next-line t3code/no-untranslated-copy -- test data
          title: "Compact change",
          headBranch: "compact-branch",
          baseBranch: "main",
          isDraft: false,
          updatedAt: null,
          syncedAt: "2026-01-03T00:00:00Z",
        },
      },
    ],
  };
  // Browser tests share one localStorage; start from the default simple cards.
  localStorage.removeItem(BOT_THREADS_COMPACT_CARDS_STORAGE_KEY);
  localStorage.removeItem(BOT_THREADS_DETAILED_CARDS_STORAGE_KEY);
  await page.viewport(1400, 900);
  using _environment = installFakeEnvironment([coordinator, child]);
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  const coordinatorRef = scopeThreadRef(ENVIRONMENT_ID, coordinator.id);
  openBotThreadsPanel(coordinatorRef);
  using _panel = { [Symbol.dispose]: () => closeBotThreadsPanel(coordinatorRef) };
  using _storage = {
    [Symbol.dispose]: () => localStorage.removeItem(BOT_THREADS_COMPACT_CARDS_STORAGE_KEY),
  };
  const router = getRouter(
    createMemoryHistory({ initialEntries: [`/${ENVIRONMENT_ID}/${coordinator.id}`] }),
  );
  await router.load();
  await using screen = await render(<AppRoot router={router} />, { router: false });
  const row = screen.getByTestId("bot-threads-row").filter({ hasText: child.title });
  const detail = () => row.element().querySelector("[data-fork-bot-row-status]");
  await expect.element(row).toBeVisible();
  await expect.poll(detail).not.toBeNull();

  // The gear shows while its header is hovered, as the sidebar's does.
  const header = screen.getByTestId("bot-threads-group-settled");
  await header.hover();
  const gear = header
    .element()
    .closest("li")!
    .querySelector<HTMLElement>('[data-testid="sidebar-v2-card-settings"]')!;
  await page.elementLocator(gear).click();
  // The menu portals out of the rendered root.
  await page.getByTestId("sidebar-v2-compact-cards-toggle").click();

  await expect.element(row).toBeVisible();
  await expect.poll(detail).toBeNull();
});
