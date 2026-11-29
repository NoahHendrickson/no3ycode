import { describe, expect, it, vi } from "vite-plus/test";

import { switchCoordinator } from "./forkCoordinatorThreads.ts";

const success = { _tag: "Success" } as const;
const failure = { _tag: "Failure" } as const;

describe("switchCoordinator", () => {
  it.each([true, false])(
    "puts the tag back when the rules could not be sent (on: %s)",
    async (on) => {
      const setTag = vi.fn(async (_tagged: boolean) => success);
      await switchCoordinator(on, { setTag, tell: async () => false });
      expect(setTag.mock.calls).toEqual([[on], [!on]]);
    },
  );

  it("keeps the tag once the rules are sent, and sends nothing when tagging failed", async () => {
    const setTag = vi.fn(async (_tagged: boolean) => success);
    await switchCoordinator(true, { setTag, tell: async () => true });
    expect(setTag.mock.calls).toEqual([[true]]);
    const tell = vi.fn(async () => true);
    await switchCoordinator(true, { setTag: async () => failure, tell });
    expect(tell).not.toHaveBeenCalled();
  });
});
