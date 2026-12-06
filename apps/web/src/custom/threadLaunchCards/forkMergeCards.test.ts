import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ForkMergeCardThread } from "@t3tools/client-runtime/fork-merge-cards";
import {
  forkThreadRowItems,
  type ForkTimelineCards,
  type MergedThread,
  placeForkMergeCards,
  placeForkTimelineCards,
  readForkPlaces,
} from "@t3tools/client-runtime/fork-timeline-cards";
import { EnvironmentId, ThreadId, type ThreadPullRequestLink } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { forkMergeCardPlacesKey } from "./forkMergeCards";
import { type ForkThreadRow, forkThreadRowRef } from "./threadLaunch.logic";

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
    listId: `list-${list}`,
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
    listId: string;
    rowId: string;
    latestRunId: null;
  };

const launch = (threadId: string | null, environmentId: string | null = null): ForkThreadRow => ({
  kind: "launch",
  id: `row-${threadId}`,
  launch: { threadId, environmentId, title: null, callStatus: "started" } as never,
});

const rowItems = (
  listId: string,
  rows: ReadonlyArray<ForkThreadRow>,
  cards: ForkTimelineCards,
  merged: ReadonlyArray<MergedThread>,
) =>
  forkThreadRowItems(listId, rows, cards, merged, (row) =>
    forkThreadRowRef(row, EnvironmentId.make("env")),
  );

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

describe("forkThreadRowItems", () => {
  const merged = (id: string, mergedAt: string | null = null, offers = false) => ({
    key: scopedThreadKey(ref(id)),
    mergedAt,
    offers,
  });
  const drawn = (...args: Parameters<typeof rowItems>) =>
    rowItems(...args).map((item) =>
      item.kind === "strip"
        ? `strip:${item.threadRefs.map((threadRef) => threadRef.threadId).join("+")}`
        : `${item.kind}:${item.id}`,
    );

  it("puts the card at its anchor row and drops its other threads' rows", () => {
    const [card] = placeForkMergeCards([thread("a", 0, 1), thread("b", 0, 2, 1)]);
    const rows = [launch("a"), launch("other"), launch("b"), launch(null)];
    expect(drawn("list-0", rows, { merge: [card!], needsYou: null }, [])).toEqual([
      "card:row-a",
      "row:row-other",
      "row:row-null",
    ]);
  });

  it("draws the list's merges once each in one strip at the first, a carded thread on its card", () => {
    const [card] = placeForkMergeCards([thread("a", 0, 1), thread("b", 0, 2, 1)]);
    const rows = [launch("x"), launch("a"), launch("m"), launch("y"), launch("n"), launch("m")];
    // What a carded thread offers gives way to its card too.
    expect(
      drawn("list-0", rows, { merge: [card!], needsYou: null }, [
        merged("a", null, true),
        merged("m"),
        merged("n"),
      ]),
    ).toEqual(["row:row-x", "card:row-a", "strip:m+n", "row:row-y"]);
  });

  it("draws a merge under the first reply about its thread after it, and nowhere else", () => {
    const [first, second, third] = [1, 2, 3].map((minute) => `2026-12-06T10:0${minute}:00.000Z`);
    const windows = [
      { mergeOnly: true, mergeWindow: { after: null, until: first! } },
      { mergeOnly: true, mergeWindow: { after: first!, until: second! } },
      { mergeWindow: { after: second!, until: null } },
    ];
    const replies = (...threads: Parameters<typeof rowItems>[3]) =>
      windows.map((window) =>
        drawn(
          "list-0",
          [{ ...launch("a"), ...window } as ForkThreadRow],
          { merge: [], needsYou: null },
          threads,
        ),
      );
    expect(replies()).toEqual([[], [], ["row:row-a"]]);
    expect(replies(merged("a", "2026-12-06T10:01:30Z"))).toEqual([[], ["strip:a"], []]);
    expect(replies(merged("a", third))).toEqual([[], [], ["strip:a"]]);
    // What it offers next goes under the latest reply about it, after a strip there.
    expect(replies(merged("a", "2026-12-06T10:01:30Z", true))).toEqual([
      [],
      ["strip:a"],
      ["offer:offer:row-a"],
    ]);
    expect(replies(merged("a", third, true))).toEqual([[], [], ["strip:a", "offer:offer:row-a"]]);
    // No time known yet: the latest reply about it.
    expect(replies(merged("a"))).toEqual([[], [], ["strip:a"]]);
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
    expect(atRow.needsYou?.anchor).toEqual({ kind: "row", listId: "list-4", rowId: "row-b" });
  });

  it("takes its threads' rows out of a reply and stands at its anchor row", () => {
    const drawn = (...args: Parameters<typeof rowItems>) =>
      rowItems(...args).map(({ kind, id }) => `${kind}:${id}`);
    const rows = [launch("a"), launch("c"), launch("b")];
    const atReport = placeForkTimelineCards([
      waiting(thread("a", 0, 1), { askList: 0 }),
      waiting(thread("b", 0, 2), { askList: 0, since: "2026-12-05T09:00:00Z" }),
      waiting(thread("c", 1, 3), {}),
    ]);
    // At the same place a report wins (it is where the question is), so no row draws the card.
    expect(drawn("list-0", rows, atReport, [])).toEqual(["row:row-c"]);
    const atRow = placeForkTimelineCards([
      waiting(thread("a", 0, 1), { askList: 0 }),
      waiting(thread("b", 2, 2), { askList: 0 }),
    ]);
    expect(drawn("list-2", rows, atRow, [])).toEqual(["row:row-c", "card:needs-you:row-b"]);
    // A thread that asks after its PR merged keeps its merge strip line beside the card, which
    // stands for what it offers too.
    const merged = [{ key: scopedThreadKey(ref("b")), mergedAt: null, offers: true }];
    expect(drawn("list-2", rows, atRow, merged)).toEqual([
      "row:row-c",
      "card:needs-you:row-b",
      "strip:row-b",
    ]);
  });

  it("keeps a held card's lines and place while what its ready lines say stays live", () => {
    const asking = waiting(thread("a", 0, 1), { askList: 0 });
    const ready = [thread("b", 2, 2), thread("c", 2, 3)].map((base) =>
      waiting(base, { ready: true }),
    );
    const held = placeForkTimelineCards([asking, ...ready]);
    expect(held.needsYou?.mergeAll).toHaveLength(2);
    // b's row moves on to a later reply, its thread works again, and another question arrives.
    const [b, c] = ready;
    const moved = { ...b!, list: 5, listId: "list-5", busy: true };
    const asked = waiting(thread("d", 6, 4), { askList: 6 });
    const now = placeForkTimelineCards([asking, c!, moved, asked], held);
    expect(now.needsYou?.lines.map(({ kind, threadRef }) => [kind, threadRef.threadId])).toEqual([
      ["ask", "a"],
      ["ready", "b"],
      ["ready", "c"],
    ]);
    expect(now.needsYou?.lines.slice(1)).toMatchObject([
      { stage: { kind: "working" } },
      { stage: { kind: "ready" } },
    ]);
    expect(now.needsYou?.mergeAll?.every(({ stage }) => stage.kind === "ready")).toBe(false);
    // b turns to another ready PR, which the card does not show, so Merge all must not take it.
    const next = waiting(thread("b", 2, 8), { ready: true });
    expect(placeForkTimelineCards([asking, next, c!], held).needsYou?.mergeAll).toBeNull();
    const drawn = (listId: string, row: ForkThreadRow) =>
      rowItems(listId, [row], now, []).map(({ id }) => id);
    expect(drawn("list-2", { ...launch("b"), mergeOnly: true } as ForkThreadRow)).toEqual([
      "needs-you:row-b",
    ]);
    expect(drawn("list-5", launch("b"))).toEqual([]);
    // Held with nothing stacked, a ready PR does not pull the question into a card.
    expect(placeForkTimelineCards([asking, b!], { needsYou: null }).needsYou).toBeNull();
  });
});
