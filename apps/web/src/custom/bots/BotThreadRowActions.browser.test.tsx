/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
import { EnvironmentId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import type { BotThreadRowActions } from "./BotThreadRowActions";
import { BotThreadsCompactRowView } from "./BotThreadsCompactRow";

function card(actions: BotThreadRowActions, onOpen: () => void) {
  return (
    <ul>
      <BotThreadsCompactRowView
        status={{ label: "Done", tone: "done", mark: "dot" }}
        seed="row-actions-test"
        title="Queued tray icon 16px"
        time="1m"
        pullRequests={[]}
        model={null}
        statusLine={null}
        current={false}
        onOpen={onOpen}
        actions={actions}
      />
    </ul>
  );
}

const NONE: BotThreadRowActions = {
  pinned: null,
  onPin: null,
  snooze: null,
  onSettle: null,
  onUnsettle: null,
  onWake: null,
};

// fork-sprints: a sprint card wears the sidebar row's actions inside its own row target.
it("swaps the time for the row actions on hover, and an action never opens the thread", async () => {
  const onOpen = vi.fn();
  const onPin = vi.fn();
  const onSettle = vi.fn();
  await using screen = await render(card({ ...NONE, onPin, onSettle }, onOpen), { router: false });
  const time = screen.getByText("1m");
  await expect.element(time).toBeVisible();

  await userEvent.hover(screen.getByText("Queued tray icon 16px"));
  await expect.element(time).not.toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Settle thread" }));
  expect(onSettle).toHaveBeenCalledOnce();

  (screen.getByRole("button", { name: "Pin thread" }).element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  expect(onPin).toHaveBeenCalledOnce();
  expect(onOpen).not.toHaveBeenCalled();

  await userEvent.click(screen.getByText("Queued tray icon 16px"));
  expect(onOpen).toHaveBeenCalledOnce();
});

it("keeps a pinned thread's pin at rest, and a card with no actions keeps its time", async () => {
  const onUnpin = vi.fn();
  const onOpen = vi.fn();
  await using screen = await render(card({ ...NONE, pinned: { onUnpin } }, onOpen), {
    router: false,
  });
  await userEvent.hover(screen.getByText("Queued tray icon 16px"));
  await expect.element(screen.getByText("1m")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Unpin thread" }));
  expect(onUnpin).toHaveBeenCalledOnce();
  expect(onOpen).not.toHaveBeenCalled();
});

it("holds the snooze menu's button out while its menu is open", async () => {
  const onSnooze = vi.fn();
  await using screen = await render(
    card(
      {
        ...NONE,
        snooze: {
          onSnooze,
          environmentId: EnvironmentId.make("row-actions-test"),
          timestampFormat: "locale",
        },
      },
      vi.fn(),
    ),
    { router: false },
  );
  await userEvent.hover(screen.getByText("Queued tray icon 16px"));
  await userEvent.click(screen.getByRole("button", { name: "Snooze thread" }));
  await expect.element(page.getByRole("menuitem", { name: "Custom…" })).toBeVisible();
  await userEvent.hover(page.getByRole("menuitem", { name: "Custom…" }));
  await expect.element(screen.getByRole("button", { name: "Snooze thread" })).toBeVisible();
  await expect.element(screen.getByText("1m")).not.toBeVisible();
});
