import {
  EnvironmentId,
  MessageId,
  NodeId,
  RunId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import { FORK_BOT_QUIET_REPLY } from "@t3tools/shared/forkBotTags";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  buildThreadFeed,
  deriveThreadFeedPresentation,
  type ThreadFeedLatestRun,
} from "@t3tools/client-runtime/work-log/thread-feed";
import type { No3yHostKind } from "./no3yHostSheet";
import { no3yQuietFeed } from "./no3yQuietTranscript";
import { createNo3yThreadRowPlacer, NO3Y_WORK_GROUP } from "./no3yThreadRows";

const hostId = ThreadId.make("sprint");
const environmentId = EnvironmentId.make("env-1");

let ordinal = 0;
function base(id: string, run: string, second: number) {
  const timestamp = DateTime.makeUnsafe(`2026-11-29T00:00:${String(second).padStart(2, "0")}.000Z`);
  return {
    id: TurnItemId.make(id),
    threadId: hostId,
    runId: RunId.make(run),
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: ordinal++,
    status: "completed" as const,
    title: null,
    startedAt: timestamp,
    completedAt: timestamp,
    updatedAt: timestamp,
  };
}

function prompt(
  run: string,
  second: number,
  fields: Partial<Extract<OrchestrationV2TurnItem, { type: "user_message" }>> = {},
): OrchestrationV2TurnItem {
  return {
    ...base(`user-${run}`, run, second),
    type: "user_message",
    messageId: MessageId.make(`message-user-${run}`),
    createdBy: "user",
    creationSource: "mobile",
    inputIntent: "turn_start",
    text: "Start the work",
    attachments: [],
    ...fields,
  };
}

function reply(run: string, second: number, text: string): OrchestrationV2TurnItem {
  return {
    ...base(`reply-${run}`, run, second),
    type: "assistant_message",
    messageId: MessageId.make(`message-reply-${run}`),
    text,
    streaming: false,
  };
}

function launch(run: string, second: number, child: string): OrchestrationV2TurnItem {
  return {
    ...base(`launch-${child}`, run, second),
    type: "dynamic_tool",
    toolName: "mcp__t3-code__t3_thread_launch",
    input: { title: `Work on ${child}`, message: "Go" },
    output: { threadId: child },
  };
}

/** A thread's work report, which wakes the sprint (its server-made id, as on the wire). */
function report(run: string, second: number, child: string): OrchestrationV2TurnItem {
  const messageId = `message:fork-bot-work-note:${child}:run:${child}:${run}:completed`;
  return {
    ...base(`turn-item:message:${encodeURIComponent(messageId)}`, run, second),
    type: "notification",
    source: { kind: "system", forkWorkReport: { threadId: ThreadId.make(child) } },
    outcome: "updated",
    summary: `${child}: build finished`,
  };
}

function delegatedDone(run: string, second: number, child: string): OrchestrationV2TurnItem {
  return {
    ...base(`done-${child}-${run}`, run, second),
    type: "notification",
    source: {
      kind: "delegated_task",
      taskIds: [NodeId.make(`task-${child}`)],
      childThreadId: ThreadId.make(child),
    },
    outcome: "completed",
    summary: `${child} finished`,
  };
}

function compaction(run: string, second: number, failed = false): OrchestrationV2TurnItem {
  return {
    ...base(`compaction-${run}`, run, second),
    ...(failed ? { status: "failed" as const } : {}),
    type: "compaction",
    driver: null,
  };
}

function feedOf(items: ReadonlyArray<OrchestrationV2TurnItem>) {
  return buildThreadFeed(
    items.map((item, position): OrchestrationV2ProjectedTurnItem => ({
      position,
      visibility: "local",
      sourceThreadId: hostId,
      sourceItemId: item.id,
      item,
    })),
  );
}

const settled: ThreadFeedLatestRun | null = null;

function liveRun(run: string): ThreadFeedLatestRun {
  return {
    runId: RunId.make(run),
    status: "running",
    startedAt: "2026-11-29T00:00:00.000Z",
    completedAt: null,
  };
}

/** What a host's transcript shows: each row's id, with a reply's thread rows. */
function shown(
  items: ReadonlyArray<OrchestrationV2TurnItem>,
  host: No3yHostKind = "sprint",
  latestRun: ThreadFeedLatestRun | null = settled,
  revealed: string | null = null,
) {
  const quiet = no3yQuietFeed(
    feedOf(items),
    host,
    { unsettledRunId: latestRun?.runId ?? null, failedRunId: null },
    revealed,
  );
  const { feed } = quiet;
  const rows = createNo3yThreadRowPlacer()(
    deriveThreadFeedPresentation(
      feed,
      latestRun,
      new Set(),
      new Set(),
      latestRun?.startedAt,
      false,
      undefined,
      {
        toolCallVisibility: "showAll",
        revealedMessageId: null,
        workGroup: NO3Y_WORK_GROUP[host],
      },
    ),
    feed,
    latestRun,
    environmentId,
    host,
    quiet.quietRunIds,
  );
  return rows.map((row) => {
    const threadRows =
      row.type === "no3y-thread-rows"
        ? row.rows
        : "no3yThreadRows" in row
          ? row.no3yThreadRows
          : undefined;
    const label = row.type === "no3y-thread-rows" ? "standing" : row.id;
    return threadRows === undefined
      ? label
      : `${label} [${threadRows.map((thread) => ("thread" in thread ? thread.thread.threadId : thread.label)).join(", ")}]`;
  });
}

const isReply = (run: string) => (row: string) => row.startsWith(`message-reply-${run}`);

const quietWake = (run: string, second: number, child: string) => [
  report(run, second, child),
  reply(run, second + 1, FORK_BOT_QUIET_REPLY),
];

describe("no3yQuietFeed", () => {
  it("leaves out a sprint's quiet wakes, reports and all, under its launched thread's row", () => {
    expect(
      shown([
        prompt("run-1", 1),
        launch("run-1", 2, "child-a"),
        reply("run-1", 3, "Started it"),
        ...quietWake("wake-1", 4, "child-a"),
        ...quietWake("wake-2", 6, "child-a"),
        ...quietWake("wake-3", 8, "child-a"),
      ]),
    ).toEqual(["message-user-run-1", "message-reply-run-1 [child-a]"]);
  });

  it("keeps a wake that had news, and its report joins that reply", () => {
    expect(
      shown([
        prompt("run-1", 1),
        launch("run-1", 2, "child-a"),
        reply("run-1", 3, "Started it"),
        ...quietWake("wake-1", 4, "child-a"),
        report("wake-2", 6, "child-a"),
        reply("wake-2", 7, "The build is green"),
      ]),
    ).toEqual([
      "message-user-run-1",
      "message-reply-run-1 [child-a]",
      "message-reply-wake-2 [child-a]",
    ]);
  });

  it("keeps an unlaunched thread's latest report as its row, under the reply before", () => {
    expect(
      shown([
        prompt("run-1", 1),
        reply("run-1", 2, "Watching"),
        ...quietWake("wake-1", 3, "child-a"),
        ...quietWake("wake-2", 5, "child-a"),
      ]),
    ).toEqual(["message-user-run-1", "message-reply-run-1 [child-a]"]);
  });

  it("shows a quiet reply the owner asked for, a live wake, and a jump's target", () => {
    const asked = [prompt("run-1", 1), reply("run-1", 2, FORK_BOT_QUIET_REPLY)];
    expect(shown(asked)).toEqual(["message-user-run-1", "message-reply-run-1"]);
    const wake = quietWake("wake-1", 1, "child-a");
    expect(shown(wake, "sprint", liveRun("wake-1")).some(isReply("wake-1"))).toBe(true);
    expect(shown(wake, "sprint", settled, "message-reply-wake-1").some(isReply("wake-1"))).toBe(
      true,
    );
  });

  it("hides a coordinator's quiet wake only when a child's notice started it", () => {
    expect(
      shown(
        [
          prompt("run-1", 1),
          reply("run-1", 2, "Delegated it"),
          delegatedDone("wake-1", 3, "child-a"),
          reply("wake-1", 4, FORK_BOT_QUIET_REPLY),
        ],
        "coordinator",
      ),
    ).toEqual(["message-user-run-1", "message-reply-run-1"]);
    expect(shown(quietWake("wake-1", 1, "child-a"), "coordinator").some(isReply("wake-1"))).toBe(
      true,
    );
  });

  it("leaves out automatic and idle compactions, keeping a /compact the owner sent and a failure", () => {
    const compact = { text: "/compact" };
    expect(
      shown([
        prompt("run-1", 1),
        compaction("run-1", 2),
        reply("run-1", 3, "Done"),
        prompt("run-2", 4, {
          ...compact,
          createdBy: "agent",
          idleCompaction: "beforeCacheExpires",
        }),
        compaction("run-2", 5),
      ]),
    ).toEqual(["message-user-run-1", "message-reply-run-1"]);
    const explicit = shown([prompt("run-1", 1, compact), compaction("run-1", 2)]);
    expect(explicit.some((row) => row.includes("compaction-run-1"))).toBe(true);
    const failed = shown([prompt("run-1", 1), compaction("run-1", 2, true)]);
    expect(failed.some((row) => row.includes("compaction-run-1"))).toBe(true);
  });

  it("hands back the same feed when nothing hides", () => {
    const feed = feedOf([prompt("run-1", 1), reply("run-1", 2, "Done")]);
    expect(
      no3yQuietFeed(feed, "sprint", { unsettledRunId: null, failedRunId: null }, null).feed,
    ).toBe(feed);
  });

  it("keeps a jump's target even when the compaction rule would hide it", () => {
    const idle = prompt("run-1", 1, {
      text: "/compact",
      createdBy: "agent",
      idleCompaction: "beforeCacheExpires",
    });
    expect(shown([idle, compaction("run-1", 2)])).not.toContain("message-user-run-1");
    expect(
      shown([idle, compaction("run-1", 2)], "sprint", settled, "message-user-run-1"),
    ).toContain("message-user-run-1");
  });
});
