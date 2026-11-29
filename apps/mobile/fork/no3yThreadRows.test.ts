import {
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

import { buildThreadFeed, deriveThreadFeedPresentation } from "../src/lib/threadActivity";
import { placeNo3yThreadRows } from "./no3yThreadRows";

const hostId = ThreadId.make("sprint");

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

/** Each row as its id, with a reply's thread rows (`launch:<thread>` / `report:<thread>`). */
function placed(items: ReadonlyArray<OrchestrationV2TurnItem>, liveRunId: string | null = null) {
  const feed = feedOf(items);
  const rows = placeNo3yThreadRows(
    deriveThreadFeedPresentation(feed, null, new Set()),
    feed,
    liveRunId === null ? null : RunId.make(liveRunId),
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
            thread.kind === "launch"
              ? `launch:${thread.threadId}`
              : `report:${thread.report.threadId}`,
          )
          .join(", ")}]`;
  });
}

describe("placeNo3yThreadRows", () => {
  it("hangs launches under their turn's reply, once each", () => {
    expect(
      placed([
        prompt("run-1", 1),
        launch("run-1", 2, "child-a"),
        launch("run-1", 3, "child-b"),
        reply("run-1", 4, "Started both"),
      ]),
    ).toEqual([
      "message-user-run-1",
      "run-fold:run-1",
      "message-reply-run-1 [launch:child-a, launch:child-b]",
    ]);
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
      "run-fold:run-1",
      "message-reply-run-1 [launch:child-b]",
      "run-fold:run-2",
      "message-reply-run-2 [launch:child-a]",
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
      "run-fold:run-1",
      "message-reply-run-1",
      "message-user-run-2",
      "message-reply-run-2 [launch:child-a]",
    ]);
  });

  it("puts a report of a thread not launched here under its wake's reply", () => {
    expect(placed([report("run-1", 1, "child-x"), reply("run-1", 2)])).toEqual([
      "run-fold:run-1",
      "message-reply-run-1 [report:child-x]",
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
      "run-fold:run-1",
      "message-reply-run-1 [launch:child-a]",
      "standing [report:child-a]",
      "run-fold:run-2",
      "message-reply-run-2",
    ]);
  });

  it("holds the live turn's launches until it replies, and stands its reports before it", () => {
    const live = placed(
      [prompt("run-1", 1), launch("run-1", 2, "child-a"), reply("run-1", 3, "Starting", true)],
      "run-1",
    );
    expect(live.some((row) => row.includes("launch:child-a"))).toBe(false);
    expect(placed([report("run-1", 1, "child-x")], "run-1")).toEqual([
      "standing [report:child-x]",
      "run-fold:run-1",
    ]);
  });

  it("takes report notices out of the work rows it draws them for", () => {
    const feed = feedOf([report("run-1", 1, "child-x"), reply("run-1", 2)]);
    const expanded = deriveThreadFeedPresentation(feed, null, new Set([RunId.make("run-1")]));
    expect(expanded.some((row) => row.type === "activity-group")).toBe(true);
    const rows = placeNo3yThreadRows(expanded, feed, null);
    expect(rows.some((row) => row.type === "activity-group")).toBe(false);
  });

  it("returns the presentation untouched with no launches or reports", () => {
    const feed = feedOf([prompt("run-1", 1), reply("run-1", 2)]);
    const presented = deriveThreadFeedPresentation(feed, null, new Set());
    expect(placeNo3yThreadRows(presented, feed, null)).toBe(presented);
  });
});
