import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { MergeRequest } from "@t3tools/client-runtime/fork-merge-requests";
import { EnvironmentId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { AppAtomRegistryProvider } from "~/rpc/atomRegistry";

import { render } from "../../../test/render";
import { MergeRequestChip } from "./ForkThreadReadyToMerge";
import { sendMerges } from "./mergeRequests";

const request = (thread: string, latestRunId: string | null = null): MergeRequest => ({
  threadRef: scopeThreadRef(EnvironmentId.make("env"), ThreadId.make(thread)),
  link: { host: "github.com", repository: "o/r", number: 1, url: "https://github.com/o/r/pull/1" },
  latestRunId: latestRunId === null ? null : RunId.make(latestRunId),
});

/** The chip as the card draws it, sending through the real send with `tell` as the thread. */
const chip = (merge: MergeRequest, tell: () => Promise<boolean>) => (
  <AppAtomRegistryProvider>
    <MergeRequestChip
      request={merge}
      disabled={false}
      onSend={() => sendMerges([merge], () => "squash", tell)}
    />
  </AppAtomRegistryProvider>
);

describe("MergeRequestChip", () => {
  it("sends the merge once, however often it is clicked", async () => {
    const tell = vi.fn(() => Promise.resolve(true));
    await using screen = await render(chip(request("once"), tell));
    await userEvent.click(screen.getByRole("button", { name: "Merge PR" }));
    const sent = screen.getByRole("button", { name: "Sent to thread" });
    await expect.element(sent).toBeDisabled();
    await userEvent.click(sent, { force: true });
    expect(tell).toHaveBeenCalledTimes(1);
  });

  it("offers Merge PR again when the send fails", async () => {
    const tell = vi.fn(() => Promise.resolve(false));
    await using screen = await render(chip(request("fails"), tell));
    await userEvent.click(screen.getByRole("button", { name: "Merge PR" }));
    await expect.element(screen.getByRole("button", { name: "Merge PR" })).toBeEnabled();
    expect(tell).toHaveBeenCalledTimes(1);
  });

  it("keeps Sent to thread on a remounted row until the thread starts a new run", async () => {
    const sent = () => Promise.resolve(true);
    {
      await using screen = await render(chip(request("remount", "run-1"), sent));
      await userEvent.click(screen.getByRole("button", { name: "Merge PR" }));
      await expect.element(screen.getByRole("button", { name: "Sent to thread" })).toBeDisabled();
    }
    {
      await using screen = await render(chip(request("remount", "run-1"), sent));
      await expect.element(screen.getByRole("button", { name: "Sent to thread" })).toBeDisabled();
    }
    await using screen = await render(chip(request("remount", "run-2"), sent));
    await expect.element(screen.getByRole("button", { name: "Merge PR" })).toBeEnabled();
  });

  it("offers Merge PR again on a mounted row once the thread starts a new run", async () => {
    const sent = () => Promise.resolve(true);
    await using screen = await render(chip(request("mounted", "run-1"), sent));
    await userEvent.click(screen.getByRole("button", { name: "Merge PR" }));
    await expect.element(screen.getByRole("button", { name: "Sent to thread" })).toBeDisabled();
    await screen.rerender(chip(request("mounted", "run-2"), sent));
    await expect.element(screen.getByRole("button", { name: "Merge PR" })).toBeEnabled();
  });
});

describe("sendMerges", () => {
  it("asks the first thread to merge now and each later one after the PR before it", async () => {
    const tell = vi.fn((_ref: unknown, _text: string) => Promise.resolve(true));
    const second = {
      ...request("second"),
      link: {
        host: "github.com",
        repository: "o/r",
        number: 2,
        url: "https://github.com/o/r/pull/2",
      },
    };
    await sendMerges([request("first"), second], () => "squash", tell);
    expect(tell.mock.calls.map(([, text]) => text.slice(0, 40))).toEqual([
      "Merge PR #1 (https://github.com/o/r/pull",
      "Merge PR #2 (https://github.com/o/r/pull",
    ]);
    expect(tell.mock.calls[1]![1]).toContain(
      "once PR #1 (https://github.com/o/r/pull/1) has merged",
    );
  });

  it("stops at a failed send, leaving the later threads unasked", async () => {
    const tell = vi.fn(() => Promise.resolve(false));
    await sendMerges([request("a"), request("b"), request("c")], () => "squash", tell);
    expect(tell).toHaveBeenCalledTimes(1);
  });
});
