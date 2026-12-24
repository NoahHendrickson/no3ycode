import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  FORK_BOT_THREAD_TAG,
  FORK_BOT_WORK_TAG_PREFIX,
  FORK_SPRINT_TAG,
} from "@t3tools/shared/forkBotTags";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadFixture } from "../../test-fixtures";
import type { Thread } from "../../types";
import { botWorkByBot } from "./botWork";

const AT = "2026-11-29T12:00:00.000Z";

const failed: NonNullable<Thread["runtime"]> = {
  status: "failed",
  activeRunId: null,
  providerInstanceId: ProviderInstanceId.make("codex"),
  providerName: null,
  lastError: null,
  updatedAt: AT,
};

function tagged(id: string, tags: ReadonlyArray<string>, overrides: Partial<Thread> = {}): Thread {
  const thread = makeThreadFixture({ id: id as Thread["id"], ...overrides });
  return { ...thread, source: { ...thread.source, tags } };
}

const sprint = tagged("sprint", [FORK_BOT_THREAD_TAG, FORK_SPRINT_TAG]);
const child = (id: string, overrides: Partial<Thread> = {}) =>
  tagged(id, [`${FORK_BOT_WORK_TAG_PREFIX}sprint`], overrides);

describe("botWorkByBot", () => {
  it("counts only the threads the panel lists under the bot, not their subagents", () => {
    const failedSubagent = child("sub", {
      runtime: failed,
      lineage: {
        rootThreadId: ThreadId.make("child"),
        parentThreadId: ThreadId.make("child"),
        relationshipToParent: "subagent",
      },
    });
    const work = (threads: ReadonlyArray<Thread>) =>
      botWorkByBot(threads).get("environment-test:sprint")?.attention ?? null;

    expect(work([sprint, child("child"), failedSubagent])).toBeNull();
    expect(work([sprint, child("child", { runtime: failed })])).toEqual({
      status: "failed",
      count: 1,
    });
  });
});
