/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ComponentProps } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import type { ThreadRowActions } from "../threadRowActions";
import { BotThreadRowTrailingView } from "./BotThreadRowActions";
import { BotThreadsCardView } from "./BotThreadsCard";

const NONE: ThreadRowActions = {
  unpin: false,
  pin: false,
  snooze: false,
  settle: false,
  unsettle: false,
  wake: false,
};

function card(
  trailing: Partial<ComponentProps<typeof BotThreadRowTrailingView>>,
  onOpen: () => void,
) {
  return (
    <ul>
      <BotThreadsCardView
        layout="simple"
        question={null}
        status={{ label: "Done", tone: "done", mark: "dot" }}
        seed="row-actions-test"
        title="Queued tray icon 16px"
        time="1m"
        pullRequests={[]}
        model={null}
        folder={null}
        statusLine={null}
        current={false}
        onOpen={onOpen}
        trailing={
          <BotThreadRowTrailingView
            time="1m"
            pinned={false}
            actions={NONE}
            environmentId={EnvironmentId.make("row-actions-test")}
            timestampFormat="locale"
            onAction={vi.fn()}
            onSnooze={vi.fn()}
            {...trailing}
          />
        }
      />
    </ul>
  );
}

// fork-sprints: a sprint card wears the sidebar row's actions inside its own row target.
it("swaps the time for the row actions on hover, and an action never opens the thread", async () => {
  const onOpen = vi.fn();
  const onAction = vi.fn();
  await using screen = await render(
    card({ actions: { ...NONE, pin: true, settle: true }, onAction }, onOpen),
    { router: false },
  );
  const time = screen.getByText("1m");
  await expect.element(time).toBeVisible();

  await userEvent.hover(screen.getByText("Queued tray icon 16px"));
  await expect.element(time).not.toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Settle thread" }));
  expect(onAction).toHaveBeenLastCalledWith("settle");

  (screen.getByRole("button", { name: "Pin thread" }).element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  expect(onAction).toHaveBeenLastCalledWith("pin");
  expect(onOpen).not.toHaveBeenCalled();

  await userEvent.click(screen.getByText("Queued tray icon 16px"));
  expect(onOpen).toHaveBeenCalledOnce();
});

it("keeps a pinned thread's pin at rest, and a card with no actions keeps its time", async () => {
  const onOpen = vi.fn();
  const onAction = vi.fn();
  await using screen = await render(
    card({ pinned: true, actions: { ...NONE, unpin: true }, onAction }, onOpen),
    { router: false },
  );
  await userEvent.hover(screen.getByText("Queued tray icon 16px"));
  await expect.element(screen.getByText("1m")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Unpin thread" }));
  expect(onAction).toHaveBeenLastCalledWith("unpin");
  expect(onOpen).not.toHaveBeenCalled();
});

it("holds the snooze button out while its menu is open, and the menu never opens the thread", async () => {
  const onOpen = vi.fn();
  await using screen = await render(card({ actions: { ...NONE, snooze: true } }, onOpen), {
    router: false,
  });
  await userEvent.hover(screen.getByText("Queued tray icon 16px"));
  await userEvent.click(screen.getByRole("button", { name: "Snooze thread" }));
  const custom = page.getByRole("menuitem", { name: "Custom…" });
  await expect.element(custom).toBeVisible();
  await userEvent.hover(custom);
  await expect.element(screen.getByRole("button", { name: "Snooze thread" })).toBeVisible();
  await expect.element(screen.getByText("1m")).not.toBeVisible();
  // The separator stops nothing, so its click bubbles to the card through the portal.
  (document.querySelector('[role="menu"] [role="separator"]') as HTMLElement).click();
  expect(onOpen).not.toHaveBeenCalled();
});
