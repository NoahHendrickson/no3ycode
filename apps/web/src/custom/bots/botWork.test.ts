import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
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

  it("names the machine of the bot's running threads, its own first, and never its own turn's", () => {
    const running = { runtime: { ...failed, status: "running" as const } };
    const remote = EnvironmentId.make("studio-pc");
    // Launched from the bot's machine onto another one.
    const away = (id: string, overrides: Partial<Thread>) => {
      const thread = child(id, { environmentId: remote, ...overrides });
      const forkWorkOwner = {
        environmentId: sprint.environmentId,
        threadId: sprint.id,
        joinedAtMs: 0,
      };
      return { ...thread, source: { ...thread.source, tags: [], forkWorkOwner } };
    };
    const machine = (...threads: ReadonlyArray<Thread>) =>
      botWorkByBot([sprint, ...threads]).get("environment-test:sprint")?.machine ?? null;

    expect(machine(child("idle"), child("asks", { hasPendingUserInput: true }))).toBeNull();
    expect(botWorkByBot([{ ...sprint, ...running }]).get("environment-test:sprint")).toEqual({
      attention: null,
      working: true,
      machine: null,
    });
    expect(machine(child("runs", running))).toBe(sprint.environmentId);
    expect(machine(away("runs", running))).toBe(remote);
    expect(machine(away("runs", running), child("local", running))).toBe(sprint.environmentId);
    expect(machine(child("local", running), away("runs", running))).toBe(sprint.environmentId);
    // A thread that asks takes the status, not the machine.
    expect(machine(child("asks", { hasPendingUserInput: true }), away("runs", running))).toBe(
      remote,
    );
  });
});
