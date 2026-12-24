import { NodeId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import {
  forkDelegatedQuestionOf,
  forkWorkReportKey,
  forkWorkReportOf,
  forkWorkReportRequestId,
  forkWorkReportRequestKind,
  forkWorkReportThreadId,
} from "./forkWorkReports.ts";

describe("work report notifications", () => {
  const itemId = (messageId: string) => `turn-item:message:${encodeURIComponent(messageId)}`;

  it("reads the server's named thread and request first, and an older report from its id", () => {
    const id = itemId("message:fork-bot-work-report:mcp:t1:request-1");
    const named = forkWorkReportOf({
      id,
      summary: "Rate limiting waits for you",
      source: {
        kind: "system",
        forkWorkReport: {
          threadId: ThreadId.make("mcp:t1"),
          request: { id: RuntimeRequestId.make("request-1"), kind: "approval" },
        },
      },
    });
    expect(named).toEqual({ key: "mcp:t1:request-1", threadId: "mcp:t1", requestKind: "approval" });
    expect(forkWorkReportRequestId(named!.key, "mcp:t1")).toBe("request-1");
    expect(
      forkWorkReportOf({ id, summary: "Rate limiting has a question", source: { kind: "system" } }),
    ).toEqual({ key: "mcp:t1:request-1", threadId: null, requestKind: "question" });
    expect(
      forkWorkReportOf({ id: "turn-item:provider:x", summary: "x", source: { kind: "system" } }),
    ).toBeNull();
  });

  it("names the reporting thread, even one whose id holds colons", () => {
    const key = forkWorkReportKey(
      itemId(
        "message:fork-bot-work-report:mcp:launch:41a1:run:thread:mcp%3Alaunch%3A41a1:ordinal:9:completed",
      ),
    );
    expect(key).not.toBeNull();
    expect(forkWorkReportThreadId(key!, ["mcp:launch", "mcp:launch:41a1", "other"])).toBe(
      "mcp:launch:41a1",
    );
  });

  it("reads a watched report and ignores other notifications", () => {
    expect(forkWorkReportKey(itemId("message:fork-bot-work-seen:t1:run:x:failed"))).toBe(
      "t1:run:x:failed",
    );
    expect(forkWorkReportKey(itemId("message:scheduled-wake:t1"))).toBeNull();
    expect(forkWorkReportKey("turn-item:provider:x")).toBeNull();
    expect(forkWorkReportThreadId("t1:run:x", ["t2"])).toBeNull();
  });

  it("reads a delegated child's question as the child's report, in its parent only", () => {
    const unnamed = { kind: "delegated_task" as const, taskIds: [NodeId.make("task-1")] };
    const source = { ...unnamed, childThreadId: ThreadId.make("mcp:child") };
    const id = itemId("message:delegated-task-question:mcp:p1:request:9");
    const report = forkDelegatedQuestionOf({ id, threadId: "mcp:p1", source });
    expect(report).toEqual({
      key: "mcp:child:request:9",
      threadId: "mcp:child",
      requestKind: "question",
    });
    expect(forkWorkReportRequestId(report!.key, "mcp:child")).toBe("request:9");
    expect(forkDelegatedQuestionOf({ id, threadId: "mcp:p", source })).toBeNull();
    expect(forkDelegatedQuestionOf({ id, threadId: "mcp:p1", source: unnamed })).toBeNull();
    expect(
      forkDelegatedQuestionOf({
        id: itemId("message:delegated-task-result:mcp:p1:task-1"),
        threadId: "mcp:p1",
        source,
      }),
    ).toBeNull();
  });
});

describe("thread requests from reports", () => {
  it("tells a question or approval report from a finished one", () => {
    expect(forkWorkReportRequestKind("Rate limiting has a question")).toBe("question");
    expect(forkWorkReportRequestKind("Rate limiting needs an approval")).toBe("approval");
    expect(forkWorkReportRequestKind("Rate limiting finished")).toBeNull();
  });

  it("reads the request a report names, so its card answers that one", () => {
    expect(forkWorkReportRequestId("mcp:t1:request-1", "mcp:t1")).toBe("request-1");
    expect(forkWorkReportRequestId("mcp:t1", "mcp:t1")).toBeNull();
    expect(forkWorkReportRequestId("mcp:t2:request-1", "mcp:t1")).toBeNull();
  });
});
