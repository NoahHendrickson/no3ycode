/**
 * A conversation's merge and "needs you" cards and its merge strips, placed in its timeline — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Each card stands under the latest reply or
 * request report holding one of its threads, whose rows give way to it. Shared by web and iOS.
 */
import {
  EnvironmentId,
  type ForkNextStepsOffer,
  RunId,
  RuntimeRequestId,
  type ScopedThreadRef,
  ThreadId,
  type ThreadPullRequestKey,
  type ThreadPullRequestLink,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Equal from "effect/Equal";
import { Atom } from "effect/reactivity";

import { parseScopedThreadKey, scopedThreadKey, scopeThreadRef } from "./environment/scoped.ts";
import { forkCardShown, forkLeadTags, forkOffersShown } from "./forkCardVisibility.ts";
import {
  type ForkMergeCard,
  type ForkMergeCardThread,
  type ForkMergeStage,
  type ForkNeedsYouThread,
  forkMergeCards,
  forkMergeStage,
  forkNeedsYouCards,
} from "./forkMergeCards.ts";
import { resolveThreadOwnedCurrentPullRequestLink } from "./forkOwnedPullRequests.ts";
import { linkedThreadIds, type MessageText } from "./forkThreadLaunches.ts";
import {
  shownReadyCardLink,
  threadRowLiveState,
  threadRowMergedPullRequest,
  threadRowTurnOf,
} from "./forkThreadRowLiveState.ts";
import { forkWorkReportRequestId } from "./forkWorkReports.ts";
import type { EnvironmentThreadShell } from "./state/models.ts";
import { resolveThreadListStatus } from "./state/threadStatus.ts";

export interface ForkMergeCardLine {
  readonly threadRef: ScopedThreadRef;
  /** The PR the line is about; its thread's shell holds the live link. */
  readonly pr: ThreadPullRequestKey & { readonly url: string };
  readonly stage: ForkMergeStage;
  readonly latestRunId: RunId | null;
}

/** Plain data, compared by value, so the card changes only when what it says does. */
export interface PlacedForkMergeCard {
  readonly kind: "queue" | "ready";
  readonly base: string | null;
  readonly lines: ReadonlyArray<ForkMergeCardLine>;
  /** The row the card stands in for (its id): a row of one of its threads, under the latest
      reply holding one. */
  readonly anchorRowId: string;
}

/** Where a launched thread's row sits: its list counts the timeline's row lists in order, and
    `listId` is the timeline row that holds it. */
interface ForkThreadRowPlace {
  readonly ref: ScopedThreadRef;
  readonly list: number;
  readonly listId: string;
  readonly rowId: string;
}

/** One list of rows in a timeline: the launched threads' rows it holds, or the question and
    approval reports drawn there, whose key and kind it names. */
export interface ForkPlaceList {
  readonly id: string;
  readonly rows: ReadonlyArray<{ readonly id: string; readonly ref: ScopedThreadRef }>;
  readonly asks: ReadonlyArray<{
    readonly threadId: ThreadId;
    readonly key: string;
    readonly kind: "question" | "approval";
  }>;
  /** The turn whose own next steps the list ends with. */
  readonly offersOf?: RunId | null | undefined;
}

/** A timeline's row lists, in order, as one string (read back only by readForkPlaces): it stays
    equal while no row moves, so the lists re-render only when one does. Empty for a timeline with no
    threads, which has no cards. */
export function forkPlacesKey(lists: ReadonlyArray<ForkPlaceList>): string {
  if (!lists.some(({ rows, asks }) => rows.length + asks.length > 0)) return "";
  return lists
    .filter(({ rows, asks, offersOf }) => rows.length + asks.length > 0 || offersOf != null)
    .flatMap(({ id, rows, asks, offersOf }, list) => [
      ...rows.map((row) => [row.ref.environmentId, row.ref.threadId, list, id, row.id].join("\t")),
      ...asks.map((ask) => [ASK_PLACE, ask.threadId, list, ask.key, ask.kind].join("\t")),
      ...(offersOf == null ? [] : [[REPLY_PLACE, offersOf, list].join("\t")]),
    ])
    .join("\n");
}

/** Marks a places-key line as a request report's place, or a reply's, not a thread row's. */
const ASK_PLACE = "ask";
const REPLY_PLACE = "reply";

/** forkMergeCardPlacesKey read back, the latest place of each: every thread's row, where its card
    goes; every request report's, by its thread's id (a report names no environment); and every
    turn's list that ends with its next steps. */
export function readForkPlaces(placesKey: string): {
  readonly rows: ReadonlyArray<ForkThreadRowPlace>;
  readonly asks: ReadonlyMap<string, ForkAskPlace>;
  readonly replies: ReadonlyMap<RunId, number>;
} {
  const rows = new Map<string, ForkThreadRowPlace>();
  const asks = new Map<string, ForkAskPlace>();
  const replies = new Map<RunId, number>();
  for (const line of placesKey.split("\n")) {
    const fields = line.split("\t");
    if (fields[0] === ASK_PLACE) {
      const [, threadId, list, reportKey, kind] = fields;
      if (threadId === undefined || reportKey === undefined) continue;
      if (kind !== "question" && kind !== "approval") continue;
      asks.set(threadId, { list: Number(list), reportKey, kind });
      continue;
    }
    if (fields[0] === REPLY_PLACE) {
      if (fields[1] !== undefined) replies.set(RunId.make(fields[1]), Number(fields[2]));
      continue;
    }
    const [environmentId, threadId, list, listId, rowId] = fields;
    if (environmentId === undefined || threadId === undefined) continue;
    if (listId === undefined || rowId === undefined) continue;
    const ref = scopeThreadRef(EnvironmentId.make(environmentId), ThreadId.make(threadId));
    const key = scopedThreadKey(ref);
    rows.delete(key);
    rows.set(key, { ref, list: Number(list), listId, rowId });
  }
  return { rows: [...rows.values()], asks, replies };
}

/** A request report's place: the report (its key) and the list it counts as. */
interface ForkAskPlace {
  readonly list: number;
  readonly reportKey: string;
  readonly kind: "question" | "approval";
}

/** Next steps, and the thread that offers them. */
export interface ForkThreadOffer {
  readonly threadRef: ScopedThreadRef;
  readonly offer: ForkNextStepsOffer;
}

export type ForkNeedsYouCardLine = {
  /** The open next steps about the line's thread, its own and its project lead's. A thread with two
      lines has them on its ready one. */
  readonly offers: ReadonlyArray<ForkThreadOffer>;
} & (
  | {
      readonly kind: "ask";
      readonly threadRef: ScopedThreadRef;
      readonly requestId: RuntimeRequestId;
      readonly request: "question" | "approval";
      readonly since: string;
    }
  | ({ readonly kind: "ready" } & ForkMergeCardLine)
);

// A thread that asks while its PR is ready has a line of each kind.
export const forkNeedsYouLineKey = (line: ForkNeedsYouCardLine) =>
  `${line.kind}:${scopedThreadKey(line.threadRef)}`;

/** The line that stands open: the owner's pick (null: folded by hand) while it has something to open.
    Until then the first with next steps, which the reply above is about, else the oldest ask. */
export function forkNeedsYouOpenLine(
  lines: ReadonlyArray<ForkNeedsYouCardLine>,
  chosen: string | null | undefined,
): string | null {
  const opens = lines.filter((line) => line.kind === "ask" || line.offers.length > 0);
  if (chosen === null || opens.some((line) => forkNeedsYouLineKey(line) === chosen)) {
    return chosen ?? null;
  }
  const first = opens.find((line) => line.offers.length > 0) ?? opens[0];
  return first === undefined ? null : forkNeedsYouLineKey(first);
}

/** Whether a line's next steps already offer to merge its PR, so its own Merge PR would repeat them. */
export function forkOffersMergeOf(line: ForkNeedsYouCardLine): boolean {
  if (line.kind !== "ready") return false;
  return line.offers.some(({ offer }) =>
    offer.steps.some(({ label, button }) => {
      if (!/^merge\b/iu.test(label) && !/^merge\b/iu.test(button)) return false;
      const named = Array.from(label.matchAll(/(?:#|\bPRs? |\bpull request )(\d+)/giu), (match) =>
        Number(match[1]),
      );
      return named.length === 0 || named.includes(line.pr.number);
    }),
  );
}

/** Plain data, compared by value, as PlacedForkMergeCard is. */
export interface PlacedForkNeedsYouCard {
  readonly kind: "needs-you";
  readonly lines: ReadonlyArray<ForkNeedsYouCardLine>;
  /** The ready lines in merge order, when one Merge all can take them all. */
  readonly mergeAll: ReadonlyArray<ForkMergeCardLine> | null;
  /** Where it stands: the latest of its threads' rows, of their open requests' reports, or of the
      replies that offer the next steps it holds. */
  readonly anchor:
    | { readonly kind: "row"; readonly listId: string; readonly rowId: string }
    | { readonly kind: "report"; readonly reportKey: string }
    | { readonly kind: "reply"; readonly runId: RunId };
}

export interface ForkTimelineCards {
  readonly merge: ReadonlyArray<PlacedForkMergeCard>;
  readonly needsYou: PlacedForkNeedsYouCard | null;
}

/** What stays put while the owner answers a question (forkAnsweringHold): the "needs you" card's
    lines and place, or, at null, that nothing stacks. What its lines say stays live. */
export interface ForkHeldCards extends Pick<ForkTimelineCards, "needsYou"> {
  /** When the hold began, so a question's day can't end while the owner answers it. */
  readonly atMs: number;
}

type PlaceableThread = ForkNeedsYouThread &
  ForkThreadRowPlace & {
    readonly latestRunId: RunId | null;
    /** Its open request's report place, when that request is the one it waits on. */
    readonly askPlace: ForkAskPlace | null;
    /** The open next steps about it; `list`, the place of the lead's reply that ends with them. */
    readonly offers: ReadonlyArray<ForkThreadOffer & { readonly list: number | null }>;
  };

const offersOnLine = (thread: PlaceableThread): ReadonlyArray<ForkThreadOffer> =>
  thread.offers.map(({ threadRef, offer }) => ({ threadRef, offer }));

const placedLineOf = <T extends PlaceableThread>(line: {
  readonly thread: T;
  readonly link: ThreadPullRequestLink;
  readonly stage: ForkMergeStage;
}): ForkMergeCardLine => ({
  threadRef: line.thread.ref,
  pr: {
    host: line.link.host,
    repository: line.link.repository,
    number: line.link.number,
    url: line.link.url,
  },
  stage: line.stage,
  latestRunId: line.thread.latestRunId,
});

/** A held "needs you" card, brought up to date. A line reads ready only while its thread still
    offers that PR, so nothing merges on what the card said when the hold began. */
function placeHeldCards(
  threads: ReadonlyArray<PlaceableThread>,
  { needsYou }: Pick<ForkTimelineCards, "needsYou">,
): ForkTimelineCards {
  if (needsYou === null) return { merge: placeForkMergeCards(threads), needsYou };
  const stacked = new Set(needsYou.lines.map((line) => scopedThreadKey(line.threadRef)));
  const inStack = new Map<string, PlaceableThread>();
  const others: PlaceableThread[] = [];
  for (const thread of threads) {
    const key = scopedThreadKey(thread.ref);
    if (stacked.has(key)) inStack.set(key, thread);
    else others.push(thread);
  }
  const lines = needsYou.lines.map((line): ForkNeedsYouCardLine => {
    const thread = inStack.get(scopedThreadKey(line.threadRef));
    // Steps go once picked or dismissed; new ones wait for the hold to end.
    const offers = line.offers.filter(({ offer }) =>
      thread?.offers.some((open) => open.offer.id === offer.id),
    );
    if (line.kind === "ask") return { ...line, offers };
    const link = thread?.pullRequests.find(({ url }) => url === line.pr.url);
    if (thread === undefined || link === undefined) {
      return { ...line, offers, stage: { kind: "open" } };
    }
    const stage = forkMergeStage(link, null, thread.busy);
    const offered = stage.kind !== "ready" || thread.readyCard?.url === link.url;
    return {
      kind: "ready",
      offers,
      ...placedLineOf({ thread, link, stage: offered ? stage : { kind: "open" } }),
    };
  });
  const readyCards = forkMergeCards([...inStack.values()]).filter(({ kind }) => kind === "ready");
  const [only] = readyCards;
  // Merge all takes exactly the PRs the lines show: a thread may have moved on to another.
  const shown = new Set(lines.flatMap((line) => (line.kind === "ready" ? [line.pr.url] : [])));
  const all =
    readyCards.length === 1 &&
    only?.lines.length === shown.size &&
    only.lines.every(({ link }) => shown.has(link.url));
  return {
    merge: placeForkMergeCards(others),
    needsYou: { ...needsYou, lines, mergeAll: all ? only.lines.map(placedLineOf) : null },
  };
}

interface ForkCardPlace {
  readonly list: number;
  readonly anchor: PlacedForkNeedsYouCard["anchor"];
}

/** The merge cards and the "needs you" card among the loaded threads, given in place order. */
export function placeForkTimelineCards(
  threads: ReadonlyArray<PlaceableThread>,
  held: Pick<ForkTimelineCards, "needsYou"> | null = null,
): ForkTimelineCards {
  if (held !== null) return placeHeldCards(threads, held);
  const { mergeCards, needsYou } = forkNeedsYouCards(threads);
  const merge = placeCards(threads, mergeCards);
  if (needsYou === null) return { merge, needsYou: null };
  const ready = new Set(
    needsYou.lines.flatMap(({ kind, thread }) => (kind === "ready" ? [thread] : [])),
  );
  // The latest place of any of its threads: on a tie an ask's report, then a row, then a reply.
  const { anchor } = needsYou.lines
    .flatMap(({ kind, thread }): ForkCardPlace[] => {
      const { listId, rowId } = thread;
      const report = kind === "ask" ? thread.askPlace : null;
      return [
        ...(report === null
          ? []
          : [
              {
                list: report.list,
                anchor: { kind: "report", reportKey: report.reportKey } as const,
              },
            ]),
        { list: thread.list, anchor: { kind: "row", listId, rowId } },
      ];
    })
    .concat(
      needsYou.lines.flatMap(({ thread }) =>
        thread.offers.flatMap(({ list, offer }): ForkCardPlace[] =>
          list === null ? [] : [{ list, anchor: { kind: "reply", runId: offer.runId } }],
        ),
      ),
    )
    .reduce((latest, place) => (place.list > latest.list ? place : latest));
  return {
    merge,
    needsYou: {
      kind: "needs-you",
      anchor,
      mergeAll: needsYou.mergeAll?.lines.map(placedLineOf) ?? null,
      lines: needsYou.lines.map((line): ForkNeedsYouCardLine => {
        if (line.kind === "ready") {
          return { kind: "ready", offers: offersOnLine(line.thread), ...placedLineOf(line) };
        }
        return {
          kind: "ask",
          offers: ready.has(line.thread) ? [] : offersOnLine(line.thread),
          threadRef: line.thread.ref,
          requestId: RuntimeRequestId.make(line.ask.id),
          request: line.ask.kind,
          since: line.ask.since,
        };
      }),
    },
  };
}

/** The merge cards among the loaded threads, given in place order, each anchored at the first of
    its threads' rows in the latest row list that holds one. */
export function placeForkMergeCards<
  T extends ForkMergeCardThread & ForkThreadRowPlace & { readonly latestRunId: RunId | null },
>(threads: ReadonlyArray<T>): ReadonlyArray<PlacedForkMergeCard> {
  return placeCards(threads, forkMergeCards(threads));
}

function placeCards<
  T extends ForkMergeCardThread & ForkThreadRowPlace & { readonly latestRunId: RunId | null },
>(threads: ReadonlyArray<T>, cards: ReadonlyArray<ForkMergeCard<T>>): PlacedForkMergeCard[] {
  return cards.map((card) => {
    const members = card.lines.map((line) => line.thread);
    const anchor = threads.find(
      (thread) =>
        members.includes(thread) &&
        thread.list === Math.max(...members.map((member) => member.list)),
    )!;
    return {
      kind: card.kind,
      base: card.base,
      anchorRowId: anchor.rowId,
      lines: card.lines.map(({ thread, link, stage }) => ({
        threadRef: thread.ref,
        pr: { host: link.host, repository: link.repository, number: link.number, url: link.url },
        // Queues keep their dependencies even when a settled thread no longer offers its PR.
        stage: stage.kind === "ready" && thread.readyCard === null ? { kind: "open" } : stage,
        latestRunId: thread.latestRunId,
      })),
    };
  });
}

/** When a thread's merge has to land for a reply to hold its merge strip line: after the reply
    about the thread before this one, up to this one. An open end is null. */
export interface ForkMergeWindow {
  readonly after: string | null;
  readonly until: string | null;
}

/** A thread's row under a reply, as far as the cards read it. */
interface ForkPlacedThreadRow {
  readonly kind: "launch" | "report";
  readonly id: string;
  /** Set when several replies are about the thread. */
  readonly mergeWindow?: ForkMergeWindow;
  /** An earlier reply about the thread, whose row has moved on: it draws only a merge strip. */
  readonly mergeOnly?: boolean;
  /** The reply's text links the thread, so the link stands for its row there. */
  readonly linked?: boolean;
}

/** A settled reply, by the index of its row. */
export interface ForkReplyPlace {
  readonly index: number;
  readonly createdAt: string;
}

/** The settled replies about each launched thread, in the order given: those whose wake it reported
    in, or whose text links it. A reply whose wake answers the thread inline is not one. */
export function forkRepliesAbout(
  replies: Iterable<ForkReplyPlace & { readonly runId: RunId; readonly message: MessageText }>,
  threads: {
    readonly launched: ReadonlySet<ThreadId>;
    readonly reportThreadsByRun: ReadonlyMap<RunId, ReadonlySet<ThreadId>>;
    readonly inlineThreadsByRun: ReadonlyMap<RunId, ReadonlySet<ThreadId>>;
  },
): ReadonlyMap<ThreadId, ReadonlyArray<ForkReplyPlace>> {
  const about = new Map<ThreadId, ForkReplyPlace[]>();
  if (threads.launched.size === 0) return about;
  for (const { runId, message, index, createdAt } of replies) {
    const inline = threads.inlineThreadsByRun.get(runId);
    for (const threadId of new Set([
      ...(threads.reportThreadsByRun.get(runId) ?? []),
      ...linkedThreadIds(message),
    ])) {
      if (!threads.launched.has(threadId) || inline?.has(threadId)) continue;
      const places = about.get(threadId) ?? [];
      places.push({ index, createdAt });
      about.set(threadId, places);
    }
  }
  return about;
}

/** What each reply about a launched thread, in order, says of its row: the last one holds it, the
    others only a merge that lands in their window. */
export function forkMergeWindows(
  replies: ReadonlyArray<{ readonly createdAt: string }>,
): ReadonlyArray<Pick<ForkPlacedThreadRow, "mergeWindow" | "mergeOnly">> {
  if (replies.length < 2) return replies.map(() => ({}));
  return replies.map((reply, at) => {
    const last = at === replies.length - 1;
    const after = replies[at - 1]?.createdAt ?? null;
    return last
      ? { mergeWindow: { after, until: null } }
      : { mergeWindow: { after, until: reply.createdAt }, mergeOnly: true };
  });
}

/** A listed thread, as far as its row under a reply goes. */
export interface ForkRowThread {
  /** Its scopedThreadKey. */
  readonly key: string;
  /** Set once its own current PR has merged; `at` is null until the PR's snapshot says when. */
  readonly merged: { readonly at: string | null } | null;
  /** It has next steps open to its owner (fork-next-steps). */
  readonly offers: boolean;
  /** Its launch row is its ready-to-merge card. */
  readonly readyCard: boolean;
}

/** How a question's or approval's report draws in its host's conversation: as the "needs you" card,
    as its thread's row while that card holds it, as its own open card (which still checks that the
    thread waits on this request), or settled; "unknown" when its thread is not on the list. */
export function forkRequestPlace(
  { needsYou }: Pick<ForkTimelineCards, "needsYou">,
  request: { readonly reportKey: string; readonly requestId: RuntimeRequestId | null },
  thread: EnvironmentThreadShell | null,
): "needs-you" | "in-needs-you" | "open" | "settled" | "unknown" {
  // The card stands at its report even when that thread lives on another environment.
  if (needsYou?.anchor.kind === "report" && needsYou.anchor.reportKey === request.reportKey) {
    return "needs-you";
  }
  if (thread === null) return "unknown";
  const held = needsYou?.lines.some(
    (line) =>
      line.kind === "ask" &&
      line.requestId === request.requestId &&
      line.threadRef.threadId === thread.id,
  );
  if (held === true) return "in-needs-you";
  return request.requestId !== null && thread.source.pendingRuntimeRequest != null
    ? "open"
    : "settled";
}

/** What a reply ends with: the "needs you" card when it stands here, the turn's own next steps
    unless that card holds them, or nothing. */
export function forkReplySteps(
  { needsYou }: Pick<ForkTimelineCards, "needsYou">,
  runId: RunId | null | undefined,
  offers: ReadonlyArray<ForkNextStepsOffer>,
): PlacedForkNeedsYouCard | ForkNextStepsOffer | null {
  if (runId == null) return null;
  if (needsYou?.anchor.kind === "reply" && needsYou.anchor.runId === runId) return needsYou;
  const offer = offers.find((candidate) => candidate.runId === runId);
  const held = needsYou?.lines.some((line) =>
    line.offers.some((nested) => nested.offer.id === offer?.id),
  );
  return offer === undefined || held === true ? null : offer;
}

/** What a row list draws: a merge or "needs you" card, the list's one merge strip, a thread's own
    row, or only the next steps a merged thread offers. */
export type ForkThreadRowItem<Row> =
  | {
      readonly kind: "card";
      readonly id: string;
      readonly card: PlacedForkMergeCard | PlacedForkNeedsYouCard;
    }
  | {
      readonly kind: "strip";
      readonly id: string;
      readonly threadRefs: ReadonlyArray<ScopedThreadRef>;
    }
  | { readonly kind: "row" | "offer"; readonly id: string; readonly row: Row };

/** Whether a merge falls in a reply's window. One with no known time counts as the latest. */
function mergedWithin(mergedAt: string | null, { after, until }: ForkMergeWindow): boolean {
  const at = mergedAt === null ? Number.NaN : Date.parse(mergedAt);
  if (Number.isNaN(at)) return until === null;
  return (after === null || at > Date.parse(after)) && (until === null || at <= Date.parse(until));
}

/** A reply's thread rows as drawn, in the timeline row `listId`. A carded thread's rows give way to
    its card; a held "needs you" card stays in its list when its anchor row moves on. A merged thread
    is a line of the strip under the first reply about it after the merge, even while in the "needs
    you" card; its offer goes under the latest reply, unless in that card. */
export function forkThreadRowItems<Row extends ForkPlacedThreadRow>(
  listId: string,
  rows: ReadonlyArray<Row>,
  { merge, needsYou }: ForkTimelineCards,
  threads: ReadonlyArray<ForkRowThread>,
  refOf: (row: Row) => ScopedThreadRef | null,
): ReadonlyArray<ForkThreadRowItem<Row>> {
  const cardOf = new Map<string, PlacedForkMergeCard>();
  for (const card of merge) {
    for (const line of card.lines) cardOf.set(scopedThreadKey(line.threadRef), card);
  }
  const threadOf = new Map(threads.map((thread) => [thread.key, thread]));
  const stacked = new Set(needsYou?.lines.map((line) => scopedThreadKey(line.threadRef)) ?? []);
  const items: ForkThreadRowItem<Row>[] = [];
  // By thread, since a replayed launch call gives one thread two rows.
  const strip = new Map<string, ScopedThreadRef>();
  let stripAt: { readonly index: number; readonly id: string } | null = null;
  for (const row of rows) {
    const { id } = row;
    const launch: ForkPlacedThreadRow | null = row.kind === "launch" ? row : null;
    const ref = refOf(row);
    const key = ref === null ? null : scopedThreadKey(ref);
    const card = launch === null || key === null ? undefined : cardOf.get(key);
    const thread = key === null ? undefined : threadOf.get(key);
    const inStack = launch !== null && key !== null && stacked.has(key);
    if (
      inStack &&
      needsYou?.anchor.kind === "row" &&
      needsYou.anchor.listId === listId &&
      needsYou.anchor.rowId === id
    ) {
      // Its own id: the row's strip can stand beside it.
      items.push({ kind: "card", id: `needs-you:${id}`, card: needsYou });
    }
    if (card !== undefined) {
      if (launch?.mergeOnly !== true && card.anchorRowId === id) {
        items.push({ kind: "card", id, card });
      }
    } else if (ref !== null && key !== null && thread?.merged != null) {
      const mergeWindow = launch?.mergeWindow;
      if (mergeWindow === undefined || mergedWithin(thread.merged.at, mergeWindow)) {
        stripAt ??= { index: items.length, id };
        strip.set(key, ref);
      }
      if (thread.offers && !inStack && launch?.mergeOnly !== true) {
        items.push({ kind: "offer", id: `offer:${id}`, row });
      }
    } else if (!inStack && launch?.mergeOnly !== true) {
      // A linked thread's link stands for its row, not for a card or an offer.
      const drawn =
        row.linked !== true || thread?.offers === true || (launch !== null && thread?.readyCard);
      if (drawn === true) items.push({ kind: "row", id, row });
    }
  }
  if (stripAt !== null) {
    const threadRefs = [...strip.values()];
    items.splice(stripAt.index, 0, { kind: "strip", id: stripAt.id, threadRefs });
  }
  return items;
}

const NO_CARDS: ForkTimelineCards = { merge: [], needsYou: null };
const NO_CARDS_ATOM = Atom.make(NO_CARDS);
const NO_THREADS_ATOM = Atom.make<ReadonlyArray<ForkRowThread>>([]);

export interface ForkTimelinePlaces {
  /** forkPlacesKey */
  readonly placesKey: string;
  /** The conversation, when it answers its threads' questions and approvals in place, so they can
      stack in a "needs you" card. */
  readonly host: ScopedThreadRef | null;
}

/** A client's live cards and rows, read from its thread shells; `readyCardsShown` holds the PRs
    whose ready-to-merge card it has drawn. */
export function createForkTimelineCardAtoms(
  threadShellAtom: (ref: ScopedThreadRef) => Atom.Atom<EnvironmentThreadShell | null>,
  readyCardsShown: ReadonlySet<string>,
) {
  // Keyed by value: Effect compares plain objects structurally.
  const cards = Atom.family((key: ForkTimelinePlaces & { held: ForkHeldCards | null }) => {
    const { placesKey, host, held } = key;
    const { rows, asks, replies } = readForkPlaces(placesKey);
    return Atom.make((get) => {
      const hostShell = host === null ? null : get(threadShellAtom(host));
      const leadTags = forkLeadTags(hostShell);
      const leadOffers =
        host === null || hostShell === null
          ? []
          : forkOffersShown(get, leadTags, hostShell, held?.atMs).map((offer) => ({
              threadRef: host,
              offer,
              list: replies.get(offer.runId) ?? null,
            }));
      return placeForkTimelineCards(
        rows.flatMap((place) => {
          const shell = get(threadShellAtom(place.ref));
          if (shell === null) return [];
          const live = threadRowLiveState(shell, threadRowTurnOf(resolveThreadListStatus(shell)));
          // Only the request its report shows a card for, still open, waits on the owner here.
          const askPlace = (host === null ? undefined : asks.get(place.ref.threadId)) ?? null;
          const pending = shell.source.pendingRuntimeRequest;
          const asked =
            askPlace !== null &&
            pending !== null &&
            forkWorkReportRequestId(askPlace.reportKey, shell.id) === pending.id &&
            (askPlace.kind === "approval" ||
              forkCardShown(
                get,
                leadTags,
                { id: pending.id, since: DateTime.formatIso(pending.createdAt) },
                held?.atMs,
              ));
          return [
            {
              ...place,
              pullRequests: shell.pullRequests,
              branch: shell.branch,
              own: resolveThreadOwnedCurrentPullRequestLink(shell),
              readyCard: shownReadyCardLink(live, readyCardsShown),
              busy: !live.idle,
              scope: `${shell.environmentId}\t${shell.projectId}`,
              latestRunId: shell.latestRun?.runId ?? null,
              askPlace: asked ? askPlace : null,
              offers:
                host === null
                  ? []
                  : [
                      ...leadOffers.filter(({ offer }) => offer.about === shell.id),
                      // Its latest alone, as under its row.
                      ...forkOffersShown(get, leadTags, shell, held?.atMs)
                        .slice(0, 1)
                        .map((offer) => ({ threadRef: place.ref, offer, list: null })),
                    ],
              ask: asked
                ? {
                    id: pending.id,
                    kind: askPlace.kind,
                    since: DateTime.formatIso(pending.createdAt),
                  }
                : null,
            },
          ];
        }),
        held,
      );
    }).pipe(
      Atom.withEquality<ForkTimelineCards>(Equal.equals),
      Atom.withLabel("fork-timeline-cards"),
    );
  });

  // Compared by value, so a list re-renders only when what one of its rows draws changes.
  const rowThreads = Atom.family((key: { threadKeys: string; host: ScopedThreadRef | null }) => {
    const { threadKeys, host } = key;
    const refs = threadKeys.split("\n").flatMap((entry) => parseScopedThreadKey(entry) ?? []);
    return Atom.make((get) => {
      const leadTags = host === null ? null : forkLeadTags(get(threadShellAtom(host)));
      return refs.flatMap((ref): ForkRowThread[] => {
        const shell = get(threadShellAtom(ref));
        if (shell === null) return [];
        const link = threadRowMergedPullRequest(shell);
        const live = threadRowLiveState(shell, threadRowTurnOf(resolveThreadListStatus(shell)));
        return [
          {
            key: scopedThreadKey(ref),
            merged: link === null ? null : { at: link.snapshot?.mergedAt ?? null },
            offers: forkOffersShown(get, leadTags, shell).length > 0,
            readyCard: shownReadyCardLink(live, readyCardsShown) !== null,
          },
        ];
      });
    }).pipe(
      Atom.withEquality<ReadonlyArray<ForkRowThread>>(Equal.equals),
      Atom.withLabel("fork-row-threads"),
    );
  });

  return {
    /** The cards a timeline shows; `held`, what they keep while the owner answers a question. */
    cardsAtom: ({ placesKey, host }: ForkTimelinePlaces, held: ForkHeldCards | null) =>
      placesKey === "" ? NO_CARDS_ATOM : cards({ placesKey, host, held }),
    /** What decides how these threads' rows draw in `host`'s chat; a thread not listed is left
        out. */
    rowThreadsAtom: (refs: ReadonlyArray<ScopedThreadRef>, host: ScopedThreadRef | null) =>
      refs.length === 0
        ? NO_THREADS_ATOM
        : rowThreads({ threadKeys: refs.map(scopedThreadKey).join("\n"), host }),
  };
}
