import type { ThreadPullRequestLink } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { type ForkMergeCardThread, forkMergeCards, forkMergeStage } from "./forkMergeCards.ts";

function pr(
  number: number,
  source: ThreadPullRequestLink["source"],
  snapshot: Partial<NonNullable<ThreadPullRequestLink["snapshot"]>> = {},
): ThreadPullRequestLink {
  return {
    host: "github.com",
    repository: "noahhendrickson/no3ycode",
    number,
    url: `https://github.com/NoahHendrickson/no3ycode/pull/${number}`,
    source,
    linkedAt: "2026-12-05T20:00:00.000Z",
    stack: null,
    snapshot: {
      state: "open",
      title: `PR ${number}`,
      headBranch: `t3/branch-${number}`,
      baseBranch: "custom",
      isDraft: false,
      updatedAt: "2026-12-05T20:00:00Z",
      syncedAt: "2026-12-05T20:00:00.000Z",
      closedAt: null,
      mergedAt: null,
      checksState: "passing",
      mergeability: "mergeable",
      ...snapshot,
    } as NonNullable<ThreadPullRequestLink["snapshot"]>,
  } as ThreadPullRequestLink;
}

function thread(
  own: ThreadPullRequestLink,
  options: {
    readonly watches?: ReadonlyArray<ThreadPullRequestLink>;
    readonly ready?: boolean;
    readonly busy?: boolean;
    readonly scope?: string;
  } = {},
): ForkMergeCardThread {
  return {
    branch: own.snapshot?.headBranch ?? null,
    // A watch the agent started, ended once the PR merged.
    pullRequests: [own, ...(options.watches ?? []).map((link) => ({ ...link, endedWatch: {} }))],
    own,
    readyCard: options.ready === true ? own : null,
    busy: options.busy ?? false,
    scope: options.scope ?? "env/project",
  } as ForkMergeCardThread;
}

const merged = {
  state: "merged",
  mergedAt: "2026-12-05T20:44:59Z",
  mergeability: "unknown",
} as const;

/** Each card as its kind, base and lines' PR numbers and stages. */
const read = (cards: ReturnType<typeof forkMergeCards>) =>
  cards.map((card) => ({
    kind: card.kind,
    base: card.base,
    lines: card.lines.map((line) => ({ number: line.link.number, stage: line.stage })),
  }));

describe("forkMergeCards", () => {
  it("reads threads that wait on each other's PRs as one queue in merge order", () => {
    // The 2026-12-05 merge of four PRs: each thread watched the PR merging before its own.
    const ios = thread(pr(660, "created", merged));
    const cards = thread(pr(661, "created", { checksState: "pending" }), {
      watches: [pr(660, "agent", merged)],
    });
    const icons = thread(pr(659, "created"), { watches: [pr(661, "agent")] });
    const rename = thread(pr(658, "created"), { watches: [pr(659, "agent")] });

    const [queue] = forkMergeCards([rename, icons, cards, ios]);
    expect(queue?.lines.map((line) => line.thread)).toEqual([ios, cards, icons, rename]);
    expect(read([queue!])).toEqual([
      {
        kind: "queue",
        base: "custom",
        lines: [
          { number: 660, stage: { kind: "merged" } },
          { number: 661, stage: { kind: "checks-running" } },
          { number: 659, stage: { kind: "after", number: 661 } },
          { number: 658, stage: { kind: "after", number: 659 } },
        ],
      },
    ]);
  });

  it("waits on no PR a thread only links, without watching it", () => {
    const linked = {
      ...thread(pr(2, "created")),
      pullRequests: [pr(2, "created"), pr(1, "agent")],
    };
    expect(forkMergeCards([thread(pr(1, "created")), linked])).toEqual([]);
  });

  it("waits on no closed PR, as it will not merge", () => {
    const closed = thread(pr(1, "created", { state: "closed" }));
    const next = thread(pr(2, "created"), { watches: [pr(1, "agent", { state: "closed" })] });
    expect(read(forkMergeCards([closed, next]))[0]!.lines).toEqual([
      { number: 1, stage: { kind: "closed" } },
      { number: 2, stage: { kind: "ready" } },
    ]);
  });

  it("joins two or more ready PRs no queue holds into one card, in the order given", () => {
    const a = thread(pr(1, "created"), { ready: true });
    const b = thread(pr(2, "created"), { ready: true, busy: true });
    const lone = thread(pr(3, "created"));

    expect(read(forkMergeCards([a, lone, b]))).toEqual([
      {
        kind: "ready",
        base: "custom",
        lines: [
          { number: 1, stage: { kind: "ready" } },
          { number: 2, stage: { kind: "working" } },
        ],
      },
    ]);
  });

  it("joins ready PRs only within one scope, repository and base", () => {
    const other = (
      number: number,
      snapshot: Partial<NonNullable<ThreadPullRequestLink["snapshot"]>>,
    ) => thread(pr(number, "created", snapshot), { ready: true });
    const elsewhere = { ...pr(4, "created"), repository: "o/other" } as ThreadPullRequestLink;
    const cards = forkMergeCards([
      thread(pr(1, "created"), { ready: true }),
      other(2, { baseBranch: "main" }),
      thread(pr(3, "created"), { ready: true, scope: "env/other-project" }),
      thread(elsewhere, { ready: true }),
      thread(pr(5, "created"), { ready: true }),
    ]);
    expect(read(cards)).toEqual([
      {
        kind: "ready",
        base: "custom",
        lines: [
          { number: 1, stage: { kind: "ready" } },
          { number: 5, stage: { kind: "ready" } },
        ],
      },
    ]);
  });

  it("leaves a lone ready PR, and a stacked one, to their own cards", () => {
    const stacked = { ...pr(2, "created"), stack: { id: "s", layers: [] } } as never;
    expect(forkMergeCards([thread(pr(1, "created"), { ready: true })])).toEqual([]);
    expect(
      forkMergeCards([
        thread(pr(1, "created"), { ready: true }),
        { ...thread(stacked, { ready: true }) },
      ]),
    ).toEqual([]);
  });

  it("never queues a PR the thread owns, nor one no thread here owns", () => {
    // The same PR on its own branch is owned, not waited on; #9 has no thread in the list.
    const own = pr(1, "created");
    const sameBranch = { ...pr(1, "agent"), source: "agent" } as ThreadPullRequestLink;
    expect(
      forkMergeCards([
        thread(own, { watches: [sameBranch] }),
        thread(pr(2, "created"), { watches: [pr(9, "agent")] }),
      ]),
    ).toEqual([]);
  });

  it("lists a merged PR first even when it went before the PR it waited on", () => {
    const first = thread(pr(1, "created"));
    const second = thread(pr(2, "created", merged), { watches: [pr(1, "agent")] });

    expect(read(forkMergeCards([first, second]))[0]!.lines.map((line) => line.number)).toEqual([
      2, 1,
    ]);
  });

  it("puts a queued thread in no ready card", () => {
    const first = thread(pr(1, "created"), { ready: true });
    const second = thread(pr(2, "created"), { ready: true, watches: [pr(1, "agent")] });
    const other = thread(pr(3, "created"), { ready: true });
    expect(forkMergeCards([first, second, other]).map((card) => card.kind)).toEqual(["queue"]);
  });
});

describe("forkMergeStage", () => {
  it.each([
    ["merged", pr(1, "created", merged), null, false, { kind: "merged" }],
    ["closed", pr(1, "created", { state: "closed" }), null, false, { kind: "closed" }],
    ["waiting first", pr(1, "created"), pr(2, "agent"), true, { kind: "after", number: 2 }],
    [
      "failing",
      pr(1, "created", { checksState: "failing" }),
      null,
      true,
      { kind: "checks-failing" },
    ],
    [
      "conflicting",
      pr(1, "created", { mergeability: "conflicting" }),
      null,
      false,
      { kind: "conflicts" },
    ],
    [
      "its thread at work",
      pr(1, "created", { checksState: "pending" }),
      null,
      true,
      { kind: "working" },
    ],
    [
      "running checks",
      pr(1, "created", { checksState: "pending" }),
      null,
      false,
      { kind: "checks-running" },
    ],
    ["ready", pr(1, "created"), null, false, { kind: "ready" }],
    [
      "changes requested",
      pr(1, "created", { reviewDecision: "changes-requested" }),
      null,
      false,
      { kind: "open" },
    ],
  ] as const)("reads %s", (_name, own, after, busy, stage) => {
    expect(forkMergeStage(own, after, busy)).toEqual(stage);
  });
});
