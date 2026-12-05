/** Fork port of upstream's Sidebar.wokeRow card case (#48716), deleted with its boring-folder
 * case. See `.fork/customizations.yaml#sidebar-v2-card-rows`. */
import { createMemoryHistory } from "@tanstack/react-router";
import { DEFAULT_CLIENT_SETTINGS, MAX_INTERFACE_FONT_SIZE } from "@t3tools/contracts/settings";
import type * as Context from "effect/Context";
import { expect, it, onTestFinished, vi } from "vite-plus/test";
import { commands, page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { AppRoot } from "~/AppRoot";
// The thread route loads ChatView lazily; its first transform would eat the test's timeout.
import "~/components/ChatView";
import { THREAD_SIDEBAR_WIDTH_STORAGE_KEY } from "~/components/threadSidebarWidth";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import {
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../../test/fakeEnvironment";
import { render } from "../../test/render";

// The socket is the only fake layer.
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

// Fork cards offer Snooze only on a server that can snooze, which the fake server does not say.
vi.mock(import("~/state/entities"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    useServerConfigs: () =>
      new Map(
        [...actual.useServerConfigs()].map(([id, config]) => [
          id,
          {
            ...config,
            environment: {
              ...config.environment,
              capabilities: {
                ...config.environment.capabilities,
                threadSnooze: true,
                threadSettlement: true,
                threadPinning: true,
              },
            },
          },
        ]),
      ),
  };
});

vi.mock(import("~/rpc/requestLatencyState"), async (original) => ({
  ...(await original()),
  trackRpcRequestSent: () => {},
}));

// A narrow sidebar at the largest interface font crowds the card's actions.
it.each([{ row: "sidebar-row-card", boringSidebarEnabled: false, sidebarWidth: 208 }])(
  "keeps the snooze menu open on a crowded woke $row",
  async ({ row: rowTestId, boringSidebarEnabled, sidebarWidth }) => {
    await page.viewport(1400, 900);
    localStorage.setItem(THREAD_SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidth));
    document.documentElement.style.fontSize = `${MAX_INTERFACE_FONT_SIZE}px`;
    onTestFinished(() => {
      localStorage.removeItem(THREAD_SIDEBAR_WIDTH_STORAGE_KEY);
      document.documentElement.style.fontSize = "";
    });
    const thread = { ...threadWithHistory("woke", 1), woke: true as const };
    using _environment = installFakeEnvironment([thread]);
    __setClientSettingsForTests({
      ...DEFAULT_CLIENT_SETTINGS,
      boringSidebarEnabled,
      onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
    });
    const router = getRouter(createMemoryHistory({ initialEntries: ["/"] }));
    await router.load();
    await using _app = await render(<AppRoot router={router} />, { router: false });
    const row = page.getByTestId(rowTestId).filter({ hasText: thread.title });
    // Fork cards keep a woke thread's status in their own cell, not upstream's Woke label.
    await expect.element(row).toBeVisible();

    // Hover shows the buttons, and hovering Snooze scrolls it into view before it is measured.
    await userEvent.hover(row);
    const snooze = row.getByRole("button", { name: "Snooze thread" });
    await userEvent.hover(snooze);
    const hoveredLeft = snooze.element().getBoundingClientRect().left;
    await commands.pointerDown();
    try {
      await expect.element(snooze).toHaveAttribute("aria-expanded", "true");
    } finally {
      // A step that fails here must not leave the button down for the tests that follow.
      await commands.pointerUp();
    }
    // Released outside a button that moved from under the pointer, the press closes the menu.
    await expect.element(snooze).toHaveAttribute("aria-expanded", "true");
    expect(snooze.element().getBoundingClientRect().left).toBe(hoveredLeft);
  },
);
