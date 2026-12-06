import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ForkMergeCardThread } from "@t3tools/client-runtime/fork-merge-cards";
import { EnvironmentId, ThreadId, type ThreadPullRequestLink } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  forkMergeCardPlacesKey,
  placeForkMergeCards,
  placeForkTimelineCards,
  readForkPlaces,
  substituteTimelineCards,
} from "./forkMergeCards";
import type { ForkThreadRow } from "./threadLaunch.logic";

const ref = (id: string) => scopeThreadRef(EnvironmentId.make("env"), ThreadId.make(id));

function pr(number: number, source: ThreadPullRequestLink["source"]): ThreadPullRequestLink {
  return {
    host: "github.com",
    repository: "o/r",
    number,
    url: `https://github.com/o/r/pull/${number}`,
    source,
    linkedAt: "2026-12-05T20:00:00.000Z",
    stack: null,
    snapshot: {
      state: "open",
      title: `PR ${number}`,
      headBranch: `b${number}`,
      baseBranch: "custom",
      isDraft: false,
      checksState: "passing",
      mergeability: "mergeable",
    },
  } as ThreadPullRequestLink;
}

/** A thread whose row sits in `list`, owning PR `own` and watching `waitsOn`'s. */
const thread = (id: string, list: number, own: number, waitsOn?: number) =>
  ({
    ref: ref(id),
    list,
    rowId: `row-${id}`,
    latestRunId: null,
    branch: `b${own}`,
    own: pr(own, "created"),
    pullRequests: [
      pr(own, "created"),
      ...(waitsOn === undefined ? [] : [{ ...pr(waitsOn, "agent"), endedWatch: {} }]),
    ],
    readyCard: null,
    busy: false,
    scope: "env/project",
  }) as ForkMergeCardThread & {
    ref: ReturnType<typeof ref>;
    list: number;
    rowId: string;
    latestRunId: null;
  };

const launch = (threadId: string | null, environmentId: string | null = null): ForkThreadRow => ({
  kind: "launch",
  id: `row-${threadId}`,
  launch: { threadId, environmentId, title: null, callStatus: "started" } as never,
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
});

describe("placeForkMergeCards", () => {
  it("anchors a queue at the first of its rows in the latest list holding one", () => {
    // a and b sit under one reply; c's row moved to a later one.
    const [card, ...rest] = placeForkMergeCards([
      thread("a", 0, 1),
      thread("b", 0, 2, 1),
      thread("other", 1, 9),
      thread("c", 2, 3, 2),
      thread("d", 2, 4, 3),
    ]);
    expect(rest).toEqual([]);
    expect(card?.anchorRowId).toBe("row-c");
    expect(card?.lines.map((line) => line.pr.number)).toEqual([1, 2, 3, 4]);
  });
});

describe("substituteTimelineCards", () => {
  it("puts the card at its anchor row and drops its other threads' rows", () => {
    const [card] = placeForkMergeCards([thread("a", 0, 1), thread("b", 0, 2, 1)]);
    const rows = [launch("a"), launch("other"), launch("b"), launch(null)];
    expect(
      substituteTimelineCards(
        rows,
        { merge: [card!], needsYou: null },
        EnvironmentId.make("env"),
      ).map(({ row, card }) => [
        row.id,
        card === null || card.kind === "needs-you" ? null : card.anchorRowId,
      ]),
    ).toEqual([
      ["row-a", "row-a"],
      ["row-other", null],
      ["row-null", null],
    ]);
  });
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

/** `thread` waiting on the owner: asking (`askList`, its request's report list) or ready. */
const waiting = (
  base: ReturnType<typeof thread>,
  wait: { readonly askList?: number; readonly since?: string; readonly ready?: boolean },
) => ({
  ...base,
  readyCard: wait.ready === true ? base.own : null,
  ask:
    wait.askList === undefined
      ? null
      : {
          id: `request-${base.rowId}`,
          kind: "question" as const,
          since: wait.since ?? "2026-12-05T08:00:00Z",
        },
  askPlace:
    wait.askList === undefined
      ? null
      : {
          list: wait.askList,
          reportKey: `${base.ref.threadId}:request-${base.rowId}`,
          kind: "question" as const,
        },
});

describe("needs-you placement", () => {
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

  it("stands at the latest place of its threads, a report or a row", () => {
    const atReport = placeForkTimelineCards([
      waiting(thread("a", 0, 1), { askList: 3 }),
      waiting(thread("b", 2, 2), { ready: true }),
    ]);
    expect(atReport.merge).toEqual([]);
    expect(atReport.needsYou?.anchor).toEqual({ kind: "report", reportKey: "a:request-row-a" });
    expect(atReport.needsYou?.lines.map((line) => line.kind)).toEqual(["ask", "ready"]);

    const atRow = placeForkTimelineCards([
      waiting(thread("a", 0, 1), { askList: 1 }),
      waiting(thread("b", 4, 2), { ready: true }),
    ]);
    expect(atRow.needsYou?.anchor).toEqual({ kind: "row", rowId: "row-b" });
  });

  it("takes its threads' rows out of a reply and stands at its anchor row", () => {
    const { merge, needsYou } = placeForkTimelineCards([
      waiting(thread("a", 0, 1), { askList: 0 }),
      waiting(thread("b", 0, 2), { askList: 0, since: "2026-12-05T09:00:00Z" }),
      waiting(thread("c", 1, 3), {}),
    ]);
    const rows = [launch("a"), launch("c"), launch("b")];
    expect(
      substituteTimelineCards(rows, { merge, needsYou }, EnvironmentId.make("env")).map(
        ({ row, card }) => [row.id, card?.kind ?? null],
      ),
      // At the same place a report wins (it is where the question is), so no row draws the card.
    ).toEqual([["row-c", null]]);
    // Anchored at c's later row instead, the stacked rows give way and c keeps its own row.
    const later = placeForkTimelineCards([
      waiting(thread("a", 0, 1), { askList: 0 }),
      waiting(thread("b", 2, 2), { askList: 0 }),
    ]);
    expect(
      substituteTimelineCards(
        [launch("a"), launch("c"), launch("b")],
        later,
        EnvironmentId.make("env"),
      ).map(({ row, card }) => [row.id, card?.kind ?? null]),
    ).toEqual([
      ["row-c", null],
      ["row-b", "needs-you"],
    ]);
  });
});
