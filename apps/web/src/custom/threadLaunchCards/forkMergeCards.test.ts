import { readForkPlaces } from "@t3tools/client-runtime/fork-timeline-cards";
import { describe, expect, it } from "vite-plus/test";

import { forkMergeCardPlacesKey } from "./forkMergeCards";
import type { ForkThreadRow } from "./threadLaunch.logic";

const launch = (threadId: string | null, environmentId: string | null = null): ForkThreadRow => ({
  kind: "launch",
  id: `row-${threadId}`,
  launch: { threadId, environmentId, title: null, callStatus: "started" } as never,
});

/** A work row holding thread `threadId`'s question or approval report, `request`. */
const askReport = (threadId: string, request: string, kind = "question") => ({
  kind: "work",
  groupedEntries: [
    {
      id: `notice-${request}`,
      itemType: "notification",
      label: "report",
      projectedItem: {
        item: {
          type: "notification",
          source: { kind: "system", forkWorkReport: { threadId, request: { id: request, kind } } },
        },
      },
    },
  ],
});

describe("forkMergeCardPlacesKey", () => {
  it("reads back each launched thread's latest row and the row list it sits in", () => {
    const rows = [
      { kind: "message", forkThreadRows: [launch("a"), launch("b")] },
      { kind: "work", groupedEntries: [] },
      { kind: "message" },
      { kind: "fork-thread-launch", launches: [launch(null), launch("c", "remote")] },
      { kind: "message", forkThreadRows: [{ kind: "report" }, launch("d"), launch("a")] },
    ] as never;
    const places = readForkPlaces(forkMergeCardPlacesKey(rows, "local" as never)).rows;
    expect(places.map(({ ref, list }) => [ref.environmentId, ref.threadId, list])).toEqual([
      ["local", "b", 0],
      ["remote", "c", 1],
      ["local", "d", 2],
      ["local", "a", 2],
    ]);
  });

  it("keeps request reports' places apart from thread rows', by thread id", () => {
    const rows = [
      { kind: "message", forkThreadRows: [launch("a")] },
      askReport("a", "r1"),
      // A thread launched on another environment: its report names only the thread.
      { kind: "message", forkThreadRows: [launch("b", "remote")] },
      askReport("b", "r2", "approval"),
    ] as never;
    const { rows: places, asks } = readForkPlaces(forkMergeCardPlacesKey(rows, "local" as never));
    expect(places.map(({ ref, list }) => [ref.environmentId, ref.threadId, list])).toEqual([
      ["local", "a", 0],
      ["remote", "b", 2],
    ]);
    expect([...asks]).toEqual([
      ["a", { list: 1, reportKey: "a:r1", kind: "question" }],
      ["b", { list: 3, reportKey: "b:r2", kind: "approval" }],
    ]);
  });

  it("knows the row each turn's own steps go under, in a chat that has threads", () => {
    const reply = (kind: string, runId: string, showAssistantMeta?: boolean) => ({
      kind,
      message: { runId },
      showAssistantMeta,
    });
    const replies = [
      reply("message", "r1", true),
      reply("message", "r2", false),
      reply("assistant-meta", "r2"),
    ];
    const rows = [{ kind: "message", forkThreadRows: [launch("a")] }, ...replies] as never;
    const places = readForkPlaces(forkMergeCardPlacesKey(rows, "local" as never));
    expect([...places.replies]).toEqual([
      ["r1", 1],
      ["r2", 2],
    ]);
    expect(forkMergeCardPlacesKey(replies as never, "local" as never)).toBe("");
  });
});
