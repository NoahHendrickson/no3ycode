import { RunId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2Run } from "@t3tools/contracts/orchestrationV2";
import { describe, expect, it } from "vite-plus/test";

import { threadRunsRevision } from "./forkThreadRunsRevision.ts";

const run = (id: string, status: OrchestrationV2Run["status"]) => ({ id: RunId.make(id), status });

describe("threadRunsRevision", () => {
  it("moves when any run starts or settles, behind a queued one too", () => {
    const revisions = [
      threadRunsRevision([run("r1", "queued"), run("r2", "queued")]),
      threadRunsRevision([run("r1", "running"), run("r2", "queued")]),
      threadRunsRevision([run("r1", "completed"), run("r2", "queued")]),
    ];
    expect(new Set(revisions).size).toBe(3);
  });
});
