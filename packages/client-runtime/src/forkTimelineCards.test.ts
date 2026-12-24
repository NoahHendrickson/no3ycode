import {
  EnvironmentId,
  RunId,
  ThreadId,
  type ThreadPullRequestLink,
  TurnItemId,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { scopedThreadKey, scopeThreadRef } from "./environment/scoped.ts";
import type { ForkMergeCardThread } from "./forkMergeCards.ts";
import {
  type ForkMergeWindow,
  forkNeedsYouOpenLine,
  forkOffersMergeOf,
  forkReplySteps,
  type ForkRowThread,
  forkThreadRowItems,
  type ForkTimelineCards,
  placeForkMergeCards,
  placeForkTimelineCards,
} from "./forkTimelineCards.ts";

interface Row {
  readonly kind: "launch";
  readonly id: string;
  readonly ref: ReturnType<typeof ref> | null;
  readonly mergeWindow?: ForkMergeWindow;
  readonly mergeOnly?: boolean;
  readonly linked?: boolean;
}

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

const launch = (threadId: string | null): Row => ({
  kind: "launch",
  id: `row-${threadId}`,
  ref: threadId === null ? null : ref(threadId),
});

const rowItems = (
  listId: string,
  rows: ReadonlyArray<Row>,
  cards: ForkTimelineCards,
  threads: ReadonlyArray<ForkRowThread>,
) => forkThreadRowItems(listId, rows, cards, threads, (row) => row.ref);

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
    expect(card?.lines[0]?.stage).toEqual({ kind: "open" });
    expect(card?.lines[1]?.stage).toEqual({ kind: "after", number: 1 });
  });
});

describe("forkThreadRowItems", () => {
  const merged = (id: string, at: string | null = null, offers = false): ForkRowThread => ({
    key: scopedThreadKey(ref(id)),
    merged: { at },
    offers,
    readyCard: false,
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

  it("draws a thread its reply links only for a ready card or an offer", () => {
    const rows = ["quiet", "ready", "offering", "unlisted"].map((id) => ({
      ...launch(id),
      linked: true,
    }));
    const open = (id: string, is: Partial<ForkRowThread>): ForkRowThread => ({
      key: scopedThreadKey(ref(id)),
      merged: null,
      offers: false,
      readyCard: false,
      ...is,
    });
    const threads = [
      open("quiet", {}),
      open("ready", { readyCard: true }),
      open("offering", { offers: true }),
    ];
    expect(drawn("list-0", rows, { merge: [], needsYou: null }, threads)).toEqual([
      "row:row-ready",
      "row:row-offering",
    ]);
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
        drawn("list-0", [{ ...launch("a"), ...window }], { merge: [], needsYou: null }, threads),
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

/** Steps the lead offered in its reply at `list`; null, when that reply is not loaded. */
const leadOffer = (id: string, list: number | null, ...labels: string[]) => ({
  threadRef: ref("lead"),
  offer: {
    id: TurnItemId.make(id),
    runId: RunId.make(`run-${id}`),
    steps: labels.map((label) => ({ label, button: "Go" })),
  },
  list,
});

/** `thread` waiting on the owner: asking (`askList`, its request's report list) or ready. */
const waiting = (
  base: ReturnType<typeof thread>,
  wait: {
    readonly askList?: number;
    readonly since?: string;
    readonly ready?: boolean;
    readonly offers?: ReadonlyArray<ReturnType<typeof leadOffer>>;
  },
) => ({
  ...base,
  offers: wait.offers ?? [],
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
    const merged = [
      { key: scopedThreadKey(ref("b")), merged: { at: null }, offers: true, readyCard: false },
    ];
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
    const drawn = (listId: string, row: Row) =>
      rowItems(listId, [row], now, []).map(({ id }) => id);
    expect(drawn("list-2", { ...launch("b"), mergeOnly: true })).toEqual(["needs-you:row-b"]);
    expect(drawn("list-5", launch("b"))).toEqual([]);
    // Held with nothing stacked, a ready PR does not pull the question into a card.
    expect(placeForkTimelineCards([asking, b!], { needsYou: null }).needsYou).toBeNull();
  });

  it("holds the steps about its threads, and stands at the reply that offers them", () => {
    const offer = leadOffer("o1", 4, "Hold PR 2 for a benchmark", "Merge PR 2 now");
    const cards = placeForkTimelineCards([
      waiting(thread("a", 0, 1), { askList: 3 }),
      waiting(thread("b", 2, 2), { ready: true, offers: [offer] }),
    ]);
    const lines = cards.needsYou!.lines;
    expect(lines.map((line) => line.offers.map((held) => held.offer.id))).toEqual([[], ["o1"]]);
    expect(cards.needsYou?.anchor).toEqual({ kind: "reply", runId: "run-o1" });
    // That reply draws the card in place of the offer; any other keeps an offer of its own.
    const other = leadOffer("o2", 5, "Something else").offer;
    expect(forkReplySteps(cards, offer.offer.runId, [offer.offer])).toBe(cards.needsYou);
    expect(forkReplySteps(cards, other.runId, [other, offer.offer])).toBe(other);

    // Steps open first; the owner's pick wins, and folding by hand sticks.
    expect(forkNeedsYouOpenLine(lines, undefined)).toBe("ready:env:b");
    expect(forkNeedsYouOpenLine(lines, "ask:env:a")).toBe("ask:env:a");
    expect(forkNeedsYouOpenLine(lines, "ask:env:answered")).toBe("ready:env:b");
    expect(forkNeedsYouOpenLine(lines, null)).toBeNull();

    // A later row, or a reply that is not loaded, leaves the card where it was; the offer is in it
    // either way, so its own reply draws none.
    for (const list of [1, null]) {
      const held = { ...offer, list };
      const elsewhere = placeForkTimelineCards([
        waiting(thread("a", 0, 1), { askList: 3 }),
        waiting(thread("b", 2, 2), { ready: true, offers: [held] }),
      ]);
      expect(elsewhere.needsYou?.anchor.kind).toBe("report");
      expect(forkReplySteps(elsewhere, offer.offer.runId, [offer.offer])).toBeNull();
    }
  });

  it("puts a thread's steps on its ready line when it asks too, and holds them with the card", () => {
    const [first, second] = [leadOffer("o1", 1, "One"), leadOffer("o2", 6, "Two")];
    const both = { askList: 0, ready: true };
    const held = placeForkTimelineCards([waiting(thread("a", 0, 1), { ...both, offers: [first] })]);
    const offersOf = (cards: ForkTimelineCards) =>
      cards.needsYou?.lines.map(({ kind, offers }) => [kind, offers.map((held) => held.offer.id)]);
    expect(offersOf(held)).toEqual([
      ["ask", []],
      ["ready", ["o1"]],
    ]);
    // While the owner answers, a new offer waits outside the card and a picked one leaves it.
    const now = placeForkTimelineCards(
      [waiting(thread("a", 0, 1), { ...both, offers: [second] })],
      held,
    );
    expect(offersOf(now)).toEqual([
      ["ask", []],
      ["ready", []],
    ]);
    expect(forkReplySteps(now, second.offer.runId, [second.offer])).toBe(second.offer);
  });

  it("tells when a line's steps already offer to merge its PR", () => {
    const merges = (...labels: string[]) => {
      const { needsYou } = placeForkTimelineCards([
        waiting(thread("a", 0, 1), { askList: 0 }),
        waiting(thread("b", 0, 51), { ready: true, offers: [leadOffer("o", 1, ...labels)] }),
      ]);
      return forkOffersMergeOf(needsYou!.lines[1]!);
    };
    expect(merges("Hold it", "Merge the benchmark fix now")).toBe(true);
    expect(merges("Merge PR #51")).toBe(true);
    expect(merges("Merge PR #52 first")).toBe(false);
    expect(merges("Hold the merge")).toBe(false);
  });
});
