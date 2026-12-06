import {
  EnvironmentId,
  MessageId,
  type OrchestrationV2ProjectedTurnItem,
  type OrchestrationV2TurnItem,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  buildThreadFeed,
  deriveThreadFeedPresentation,
  type ThreadFeedLatestRun,
} from "@t3tools/client-runtime/work-log/thread-feed";
import { createNo3yThreadRowPlacer, no3yWorkGroup } from "./no3yThreadRows";

const hostId = ThreadId.make("sprint");
const environmentId = EnvironmentId.make("env-1");

function liveRun(run: string): ThreadFeedLatestRun {
  return {
    runId: RunId.make(run),
    status: "running",
    startedAt: "2026-11-29T00:00:00.000Z",
    completedAt: null,
  };
}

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

function prompt(run: string, second: number): OrchestrationV2TurnItem {
  return {
    ...base(`user-${run}`, run, second),
    type: "user_message",
    messageId: MessageId.make(`message-user-${run}`),
    createdBy: "user",
    creationSource: "mobile",
    inputIntent: "turn_start",
    text: "Start the work",
    attachments: [],
  };
}

function reply(run: string, second: number, text = "Done", streaming = false) {
  return {
    ...base(`reply-${run}`, run, second),
    type: "assistant_message" as const,
    messageId: MessageId.make(`message-reply-${run}`),
    text,
    streaming,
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

function report(
  run: string,
  second: number,
  child: string,
  request?: "question" | "approval",
): OrchestrationV2TurnItem {
  return {
    ...base(`report-${child}-${run}`, run, second),
    type: "notification",
    source: {
      kind: "system",
      forkWorkReport: {
        threadId: ThreadId.make(child),
        ...(request === undefined
          ? {}
          : { request: { id: RuntimeRequestId.make(`request-${child}`), kind: request } }),
      },
    },
    outcome: "completed",
    summary: request === "question" ? `${child} has a question` : `${child} finished`,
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

/** Each row as its id, with a reply's thread rows (`thread:<id>`, or `label:<words>`); a row an
    earlier reply keeps only for its merge strip reads `merge:<id>`. */
function placed(items: ReadonlyArray<OrchestrationV2TurnItem>, live: string | null = null) {
  const feed = feedOf(items);
  const latestRun = live === null ? null : liveRun(live);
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
        workGroup: no3yWorkGroup,
      },
    ),
    feed,
    latestRun,
    environmentId,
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
      : `${label} [${threadRows
          .map((thread) =>
            "thread" in thread
              ? `${thread.mergeOnly === true ? "merge" : "thread"}:${thread.thread.threadId}`
              : `label:${thread.label}`,
          )
          .join(", ")}]`;
  });
}

describe("placeNo3yThreadRows", () => {
  it("hangs launches under their turn's reply, once each, with no fold of their own", () => {
    expect(
      placed([
        prompt("run-1", 1),
        launch("run-1", 2, "child-a"),
        launch("run-1", 3, "child-b"),
        reply("run-1", 4, "Started both"),
      ]),
    ).toEqual(["message-user-run-1", "message-reply-run-1 [thread:child-a, thread:child-b]"]);
  });

  it("moves a launch down to the reply of a later report about it, which draws no row", () => {
    expect(
      placed([
        prompt("run-1", 1),
        launch("run-1", 2, "child-a"),
        launch("run-1", 3, "child-b"),
        reply("run-1", 4),
        report("run-2", 5, "child-a"),
        reply("run-2", 6, "A is done"),
      ]),
    ).toEqual([
      "message-user-run-1",
      "message-reply-run-1 [merge:child-a, thread:child-b]",
      "message-reply-run-2 [thread:child-a]",
    ]);
  });

  it("moves a launch to a later reply that links its thread", () => {
    expect(
      placed([
        prompt("run-1", 1),
        launch("run-1", 2, "child-a"),
        reply("run-1", 3),
        prompt("run-2", 4),
        reply(
          "run-2",
          5,
          `See ${formatThreadLink({ environmentId: null, threadId: ThreadId.make("child-a") }, "it")}`,
        ),
      ]),
    ).toEqual([
      "message-user-run-1",
      "message-reply-run-1 [merge:child-a]",
      "message-user-run-2",
      "message-reply-run-2 [thread:child-a]",
    ]);
  });

  it("puts a report of a thread not launched here under its wake's reply, with no empty fold", () => {
    expect(placed([report("run-1", 1, "child-x"), reply("run-1", 2)])).toEqual([
      "message-reply-run-1 [thread:child-x]",
    ]);
  });

  it("keeps a question report standing where its wake starts", () => {
    expect(
      placed([
        prompt("run-1", 1),
        launch("run-1", 2, "child-a"),
        reply("run-1", 3),
        report("run-2", 4, "child-a", "question"),
        reply("run-2", 5, "It asks which radius"),
      ]),
    ).toEqual([
      "message-user-run-1",
      "message-reply-run-1 [thread:child-a]",
      "standing [thread:child-a]",
      "message-reply-run-2",
    ]);
  });

  it("marks one row of each thread to carry its next steps, never a question's", () => {
    const feed = feedOf([
      prompt("run-1", 1),
      launch("run-1", 2, "child-a"),
      reply("run-1", 3),
      report("run-2", 4, "child-a", "question"),
      report("run-2", 5, "child-x"),
      reply("run-2", 6),
      report("run-3", 7, "child-x"),
      { ...report("run-3", 8, "child-x"), id: TurnItemId.make("report-again") },
      reply("run-3", 9),
    ]);
    const rows = createNo3yThreadRowPlacer()(
      deriveThreadFeedPresentation(feed, null, new Set()),
      feed,
      null,
      environmentId,
    );
    const offering = rows.flatMap((row) => {
      const threadRows =
        row.type === "no3y-thread-rows"
          ? row.rows
          : "no3yThreadRows" in row
            ? (row.no3yThreadRows ?? [])
            : [];
      return threadRows.flatMap((thread) =>
        "thread" in thread && thread.offers ? [`${row.id} ${thread.thread.threadId}`] : [],
      );
    });
    expect(offering).toEqual(["message-reply-run-1 child-a", "message-reply-run-3 child-x"]);
  });

  it("holds the live turn's launches until it replies, and stands its reports before it", () => {
    const live = placed(
      [prompt("run-1", 1), launch("run-1", 2, "child-a"), reply("run-1", 3, "Starting", true)],
      "run-1",
    );
    expect(live.some((row) => row.includes("thread:child-a"))).toBe(false);
    expect(placed([report("run-1", 1, "child-x")], "run-1")).toEqual([
      "standing [thread:child-x]",
      "run-fold:run-1",
      "live-activity-row",
    ]);
  });

  it("folds the text before a launch, and keeps a launch that holds the turn's unloaded work", () => {
    const plan = { ...reply("run-1", 2, "The plan. ".repeat(29)), id: TurnItemId.make("plan") };
    const first = { ...plan, messageId: MessageId.make("message-plan") };
    expect(
      placed([prompt("run-1", 1), first, launch("run-1", 3, "child-a"), reply("run-1", 4)]),
    ).toEqual(["message-user-run-1", "run-fold:run-1", "message-reply-run-1 [thread:child-a]"]);
    const deferredWork = { cursor: "rest", itemCount: 200, lastOrdinal: 400 };
    expect(
      placed([
        prompt("run-1", 1),
        { ...launch("run-1", 2, "child-a"), deferredWork },
        reply("run-1", 3),
      ]),
    ).toEqual(["message-user-run-1", "run-fold:run-1", "message-reply-run-1 [thread:child-a]"]);
  });

  it("returns the presentation untouched with no launches or reports", () => {
    const feed = feedOf([prompt("run-1", 1), reply("run-1", 2)]);
    const presented = deriveThreadFeedPresentation(feed, null, new Set());
    expect(createNo3yThreadRowPlacer()(presented, feed, null, environmentId)).toBe(presented);
  });
});
