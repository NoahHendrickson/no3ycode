import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ForkMergeCardThread } from "@t3tools/client-runtime/fork-merge-cards";
import { EnvironmentId, ThreadId, type ThreadPullRequestLink } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { placeForkMergeCards } from "./forkMergeCards";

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

const thread = (own: number, waitsOn?: number): ForkMergeCardThread => ({
  branch: `b${own}`,
  own: pr(own, "created"),
  pullRequests: [pr(own, "created"), ...(waitsOn === undefined ? [] : [pr(waitsOn, "agent")])],
  readyCard: null,
  busy: false,
});

describe("placeForkMergeCards", () => {
  it("puts a queue under the latest row list holding one of its threads", () => {
    // a and b sit under one reply; c's row moved to a later one.
    const places = [
      { ref: ref("a"), list: 0 },
      { ref: ref("b"), list: 0 },
      { ref: ref("other"), list: 1 },
      { ref: ref("c"), list: 2 },
    ];
    const cards = placeForkMergeCards(places, [thread(1), thread(2, 1), thread(9), thread(3, 2)]);
    const card = cards.byThreadKey.get(scopedThreadKey(ref("a")))!;
    expect(card.anchorKey).toBe(scopedThreadKey(ref("c")));
    expect(card.lines.map((line) => line.link.number)).toEqual([1, 2, 3]);
    expect(cards.byThreadKey.get(scopedThreadKey(ref("c")))).toBe(card);
    expect(cards.byThreadKey.has(scopedThreadKey(ref("other")))).toBe(false);
  });

  it("takes the first of its rows in that list, and skips threads not loaded", () => {
    const places = [
      { ref: ref("a"), list: 0 },
      { ref: ref("gone"), list: 0 },
      { ref: ref("b"), list: 0 },
    ];
    const card = placeForkMergeCards(places, [thread(1), null, thread(2, 1)]).byThreadKey.get(
      scopedThreadKey(ref("b")),
    )!;
    expect(card.anchorKey).toBe(scopedThreadKey(ref("a")));
  });
});
