import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { PullRequestDetail } from "@t3tools/contracts/pullRequest";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { describe, expect, it } from "vite-plus/test";

import { scopeThreadRef } from "./environment/scoped.ts";
import {
  type ForkMergeCardThread,
  type ForkNeedsYouAsk,
  forkMergeCards,
  forkMergeStage,
  forkNeedsYouCards,
} from "./forkMergeCards.ts";
import {
  createForkMergeRules,
  forkMergeSent,
  forkSentMergesAtom,
  sendForkMerges,
} from "./forkMergeRequests.ts";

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

const asking = (
  base: ForkMergeCardThread,
  since: string,
  kind: ForkNeedsYouAsk["kind"] = "question",
) => ({ ...base, ask: { id: `request-${since}`, kind, since } });
const quiet = (base: ForkMergeCardThread) => ({ ...base, ask: null });

describe("forkNeedsYouCards", () => {
  it("stacks two or more asks and ready PRs in one card, asks oldest first, ready PRs after", () => {
    const later = asking(thread(pr(1, "created")), "2026-12-05T12:00:00Z");
    const ready = quiet(thread(pr(2, "created"), { ready: true }));
    const earlier = asking(thread(pr(3, "created")), "2026-12-05T08:00:00Z", "approval");
    const { mergeCards, needsYou } = forkNeedsYouCards([later, ready, earlier]);
    expect(mergeCards).toEqual([]);
    expect(needsYou?.lines.map((line) => [line.kind, line.thread])).toEqual([
      ["ask", earlier],
      ["ask", later],
      ["ready", ready],
    ]);
    expect(needsYou?.mergeAll).toBeNull();
  });

  it("leaves one ask alone to its own card, and ready PRs alone to their merge card", () => {
    const one = asking(thread(pr(1, "created")), "2026-12-05T08:00:00Z");
    expect(forkNeedsYouCards([one, quiet(thread(pr(2, "created")))]).needsYou).toBeNull();
    const readies = [1, 2].map((n) => quiet(thread(pr(n, "created"), { ready: true })));
    const { mergeCards, needsYou } = forkNeedsYouCards(readies);
    expect(needsYou).toBeNull();
    expect(mergeCards.map((card) => card.kind)).toEqual(["ready"]);
  });

  it("takes in the ready card and keeps its Merge all, but leaves a queue its own card", () => {
    const a = quiet(thread(pr(1, "created"), { ready: true }));
    const b = quiet(thread(pr(2, "created"), { ready: true }));
    const ask = asking(thread(pr(3, "created")), "2026-12-05T08:00:00Z");
    const first = quiet(thread(pr(4, "created", merged)));
    // Asks while it waits its turn in a queue: the queue's card shows it, not the stack.
    const queuedAsk = asking(
      thread(pr(5, "created"), { watches: [pr(4, "agent", merged)] }),
      "2026-12-05T07:00:00Z",
    );
    const { mergeCards, needsYou } = forkNeedsYouCards([a, b, ask, first, queuedAsk]);
    expect(mergeCards.map((card) => card.kind)).toEqual(["queue"]);
    expect(needsYou?.lines.map((line) => line.thread)).toEqual([ask, a, b]);
    expect(needsYou?.mergeAll?.lines.map((line) => line.thread)).toEqual([a, b]);
  });

  it("keeps the ready PR of a thread that asks, and its Merge all", () => {
    const a = asking(thread(pr(1, "created"), { ready: true }), "2026-12-05T08:00:00Z");
    const b = quiet(thread(pr(2, "created"), { ready: true }));
    const c = quiet(thread(pr(3, "created"), { ready: true }));
    const { needsYou } = forkNeedsYouCards([a, b, c]);
    expect(needsYou?.lines.map((line) => [line.kind, line.thread])).toEqual([
      ["ask", a],
      ["ready", a],
      ["ready", b],
      ["ready", c],
    ]);
    expect(needsYou?.mergeAll?.lines.map((line) => line.thread)).toEqual([a, b, c]);
  });

  it("says where a kept ready PR stands, so a failed one offers no merge", () => {
    const failing = quiet(thread(pr(1, "created", { checksState: "failing" }), { ready: true }));
    const working = quiet(thread(pr(2, "created"), { ready: true, busy: true }));
    const ask = asking(thread(pr(3, "created")), "2026-12-05T08:00:00Z");
    const { needsYou } = forkNeedsYouCards([failing, working, ask]);
    expect(
      needsYou?.lines.flatMap((line) => (line.kind === "ready" ? [line.stage.kind] : [])),
    ).toEqual(["checks-failing", "working"]);
  });

  it("offers no Merge all when the ready PRs merge into different bases", () => {
    const a = quiet(thread(pr(1, "created"), { ready: true }));
    const b = quiet(thread(pr(2, "created", { baseBranch: "main" }), { ready: true }));
    const ask = asking(thread(pr(3, "created")), "2026-12-05T08:00:00Z");
    expect(forkNeedsYouCards([a, b, ask]).needsYou?.mergeAll).toBeNull();
  });
});

describe("createForkMergeRules", () => {
  it("merges by the first preferred method the repository allows, else one it does", () => {
    const methodOf = (allowed: ReadonlyArray<string>, preferred: "merge" | "rebase" | null) => {
      const detail = {
        capabilities: { mergeMethods: ["merge", "squash", "rebase"] },
        mergeCapabilities: Object.fromEntries(allowed.map((method) => [method, true])),
      } as unknown as PullRequestDetail;
      return createForkMergeRules(() => Atom.make(AsyncResult.success(detail))).method(
        AtomRegistry.make(),
        { environmentId: EnvironmentId.make("env"), projectId: ProjectId.make("project") },
        pr(1, "created"),
        [preferred, null],
      );
    };
    expect(methodOf(["merge"], null)).toBe("merge");
    expect(methodOf(["merge"], "rebase")).toBe("merge");
    expect(methodOf(["merge", "squash"], null)).toBe("squash");
    expect(methodOf(["merge", "squash"], "merge")).toBe("merge");
  });
});

describe("sendForkMerges", () => {
  it("holds every PR of a batch from its first send, and lets go of the ones not sent", async () => {
    const registry = AtomRegistry.make();
    const requests = [1, 2, 3].map((number) => ({
      threadRef: scopeThreadRef(EnvironmentId.make("env"), ThreadId.make(`thread-${number}`)),
      link: {
        host: "github.com",
        repository: "o/r",
        number,
        url: `https://github.com/o/r/pull/${number}`,
      },
      latestRunId: null,
    }));
    const held = () =>
      requests.map((request) => forkMergeSent(registry.get(forkSentMergesAtom), [request]));
    const duringSends: boolean[][] = [];
    const failed = await sendForkMerges(
      registry,
      requests,
      () => "squash",
      async (threadRef) => {
        duringSends.push(held());
        return threadRef.threadId !== "thread-2";
      },
    );
    expect(duringSends).toEqual([
      [true, true, true],
      [true, true, true],
    ]);
    expect(failed).not.toBeNull();
    expect(held()).toEqual([true, false, false]);
  });
});
