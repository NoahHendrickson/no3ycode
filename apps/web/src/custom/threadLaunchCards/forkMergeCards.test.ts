import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ForkMergeCardThread } from "@t3tools/client-runtime/fork-merge-cards";
import { EnvironmentId, ThreadId, type ThreadPullRequestLink } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  forkMergeCardPlacesKey,
  placeForkMergeCards,
  readForkThreadRowPlaces,
  substituteMergeCards,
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

describe("substituteMergeCards", () => {
  it("puts the card at its anchor row and drops its other threads' rows", () => {
    const [card] = placeForkMergeCards([thread("a", 0, 1), thread("b", 0, 2, 1)]);
    const rows = [launch("a"), launch("other"), launch("b"), launch(null)];
    expect(
      substituteMergeCards(rows, [card!], EnvironmentId.make("env")).map(({ row, card }) => [
        row.id,
        card === null ? null : card.anchorRowId,
      ]),
    ).toEqual([
      ["row-a", "row-a"],
      ["row-other", null],
      ["row-null", null],
    ]);
  });
});
