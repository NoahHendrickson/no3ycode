import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ForkMergeCardThread } from "@t3tools/client-runtime/fork-merge-cards";
import { EnvironmentId, ThreadId, type ThreadPullRequestLink } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  forkMergeCardPlacesKey,
  forkThreadRowItems,
  placeForkMergeCards,
  readForkThreadRowPlaces,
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
      { kind: "work" },
      { kind: "message" },
      { kind: "fork-thread-launch", launches: [launch(null), launch("c", "remote")] },
      { kind: "message", forkThreadRows: [{ kind: "report" }, launch("d"), launch("a")] },
    ] as never;
    const places = readForkThreadRowPlaces(forkMergeCardPlacesKey(rows, "local" as never));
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
  const env = EnvironmentId.make("env");
  const merged = (id: string, mergedAt: string | null = null, offers = false) => ({
    key: scopedThreadKey(ref(id)),
    mergedAt,
    offers,
  });
  const drawn = (...args: Parameters<typeof forkThreadRowItems>) =>
    forkThreadRowItems(...args).map((item) =>
      item.kind === "strip"
        ? `strip:${item.threadRefs.map((threadRef) => threadRef.threadId).join("+")}`
        : `${item.kind}:${item.id}`,
    );

  it("puts the card at its anchor row and drops its other threads' rows", () => {
    const [card] = placeForkMergeCards([thread("a", 0, 1), thread("b", 0, 2, 1)]);
    const rows = [launch("a"), launch("other"), launch("b"), launch(null)];
    expect(drawn(rows, [card!], [], env)).toEqual(["card:row-a", "row:row-other", "row:row-null"]);
  });

  it("draws the list's merges once each in one strip at the first, a carded thread on its card", () => {
    const [card] = placeForkMergeCards([thread("a", 0, 1), thread("b", 0, 2, 1)]);
    const rows = [launch("x"), launch("a"), launch("m"), launch("y"), launch("n"), launch("m")];
    // What a carded thread offers gives way to its card too.
    expect(drawn(rows, [card!], [merged("a", null, true), merged("m"), merged("n")], env)).toEqual([
      "row:row-x",
      "card:row-a",
      "strip:m+n",
      "row:row-y",
    ]);
  });

  it("draws a merge under the first reply about its thread after it, and nowhere else", () => {
    const [first, second, third] = [1, 2, 3].map((minute) => `2026-12-06T10:0${minute}:00.000Z`);
    const windows = [
      { mergeOnly: true, mergeWindow: { after: null, until: first! } },
      { mergeOnly: true, mergeWindow: { after: first!, until: second! } },
      { mergeWindow: { after: second!, until: null } },
    ];
    const replies = (...threads: Parameters<typeof forkThreadRowItems>[2]) =>
      windows.map((window) =>
        drawn([{ ...launch("a"), ...window } as ForkThreadRow], [], threads, env),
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
