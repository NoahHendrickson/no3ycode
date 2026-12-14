import { describe, expect, it } from "vite-plus/test";

import { forkQueueCanSend, forkQueuedRunCanSend } from "./forkQueuedRunSend.ts";

const steering = { canSendNow: false, canPromoteToSteer: true, promoteSkipsCompaction: false };
const idle = { canSendNow: true, canPromoteToSteer: false, promoteSkipsCompaction: false };

describe("forkQueuedRunCanSend", () => {
  it("holds every send while the workspace folder is missing", () => {
    expect(forkQueueCanSend(idle, true)).toBe(false);
    expect(forkQueuedRunCanSend(idle, {}, true)).toBe(false);
    expect(forkQueuedRunCanSend(steering, {}, true)).toBe(false);
  });

  it("holds promotion while a stop settles, but not a send into an idle thread", () => {
    expect(forkQueuedRunCanSend(steering, { stopBlocksPromotion: true }, false)).toBe(false);
    expect(forkQueuedRunCanSend(idle, { stopBlocksPromotion: true }, false)).toBe(true);
  });

  it("steers a fresh message only past a compaction", () => {
    expect(forkQueuedRunCanSend(steering, { startsOwnTurn: true }, false)).toBe(false);
    expect(
      forkQueuedRunCanSend(
        { ...steering, promoteSkipsCompaction: true },
        { startsOwnTurn: true },
        false,
      ),
    ).toBe(true);
    expect(forkQueuedRunCanSend(steering, { startsOwnTurn: false }, false)).toBe(true);
  });

  it("offers a send whenever the thread can take one", () => {
    expect(forkQueueCanSend(idle, false)).toBe(true);
    expect(forkQueueCanSend(steering, false)).toBe(true);
    // An idle thread starts a fresh message as its own turn.
    expect(forkQueuedRunCanSend(idle, { startsOwnTurn: true }, false)).toBe(true);
  });

  it("offers nothing without a workflow", () => {
    expect(forkQueueCanSend(null, false)).toBe(false);
    expect(forkQueuedRunCanSend(null, {}, false)).toBe(false);
  });
});
