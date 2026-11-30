import { RunId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { ForkMergeRequestChip } from "./ForkThreadReadyToMerge";

describe("ForkMergeRequestChip", () => {
  it("sends the merge once, however often it is clicked", async () => {
    const onSend = vi.fn(() => Promise.resolve(true));
    await using screen = await render(
      <ForkMergeRequestChip disabled={false} sentKey="once" latestRunId={null} onSend={onSend} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Merge PR" }));
    const sent = screen.getByRole("button", { name: "Sent to thread" });
    await expect.element(sent).toBeDisabled();
    await userEvent.click(sent, { force: true });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("offers Merge PR again when the send fails", async () => {
    const onSend = vi.fn(() => Promise.resolve(false));
    await using screen = await render(
      <ForkMergeRequestChip disabled={false} sentKey="fails" latestRunId={null} onSend={onSend} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Merge PR" }));
    await expect.element(screen.getByRole("button", { name: "Merge PR" })).toBeEnabled();
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("keeps Sent to thread on a remounted row until the thread starts a new run", async () => {
    const chip = (latestRunId: string) => (
      <ForkMergeRequestChip
        disabled={false}
        sentKey="remount"
        latestRunId={RunId.make(latestRunId)}
        onSend={() => Promise.resolve(true)}
      />
    );
    {
      await using screen = await render(chip("run-1"));
      await userEvent.click(screen.getByRole("button", { name: "Merge PR" }));
      await expect.element(screen.getByRole("button", { name: "Sent to thread" })).toBeDisabled();
    }
    {
      await using screen = await render(chip("run-1"));
      await expect.element(screen.getByRole("button", { name: "Sent to thread" })).toBeDisabled();
    }
    await using screen = await render(chip("run-2"));
    await expect.element(screen.getByRole("button", { name: "Merge PR" })).toBeEnabled();
  });

  it("offers Merge PR again on a mounted row once the thread starts a new run", async () => {
    const chip = (latestRunId: string) => (
      <ForkMergeRequestChip
        disabled={false}
        sentKey="mounted"
        latestRunId={RunId.make(latestRunId)}
        onSend={() => Promise.resolve(true)}
      />
    );
    await using screen = await render(chip("run-1"));
    await userEvent.click(screen.getByRole("button", { name: "Merge PR" }));
    await expect.element(screen.getByRole("button", { name: "Sent to thread" })).toBeDisabled();
    await screen.rerender(chip("run-2"));
    await expect.element(screen.getByRole("button", { name: "Merge PR" })).toBeEnabled();
  });
});
