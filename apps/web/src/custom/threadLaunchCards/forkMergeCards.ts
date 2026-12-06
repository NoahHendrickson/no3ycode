/**
 * A conversation's merge and "needs you" cards, read live — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. This places each card under the latest
 * reply or request report holding one of its threads, where those rows give way to it.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type ForkMergeCard,
  type ForkMergeCardThread,
  type ForkMergeStage,
  type ForkNeedsYouThread,
  forkMergeCards,
  forkMergeStage,
  forkNeedsYouCards,
} from "@t3tools/client-runtime/fork-merge-cards";
import { forkWorkReportRequestId } from "@t3tools/client-runtime/fork-work-reports";
import { resolveThreadOwnedCurrentPullRequestLink } from "@t3tools/client-runtime/fork-owned-pull-requests";
import {
  shownReadyCardLink,
  threadRowLiveState,
  threadRowTurnOf,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import {
  EnvironmentId,
  type RunId,
  RuntimeRequestId,
  type ScopedThreadRef,
  ThreadId,
  type ThreadPullRequestKey,
  type ThreadPullRequestLink,
} from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { DateTime, Equal } from "effect";
import { use, useSyncExternalStore } from "react";
import { Atom } from "effect/reactivity";

import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { environmentThreadShells } from "~/state/threads";

import { forkWorkReportOfWorkEntry } from "../forkWorkReports";
import { useForkThreadHost } from "./forkThreadHost";
import { readyCardsShown } from "./mergeRequests";
import type { MergedThread } from "./forkMergeStrips";
import {
  type ForkMergeWindow,
  type ForkThreadRow,
  forkThreadRowRef,
  launchThreadRef,
} from "./threadLaunch.logic";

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

/** Every launched thread's row in the timeline, as one string (written and read only here): the
    timeline hands it to every row list, and a string stays equal while no row moves, so the lists
    re-render only when one does rather than on every derive. */
export function forkMergeCardPlacesKey(
  rows: ReadonlyArray<MessagesTimelineRow>,
  activeEnvironmentId: EnvironmentId,
): string {
  const lines: string[] = [];
  let list = 0;
  for (const row of rows) {
    const items =
      row.kind === "fork-thread-launch"
        ? row.launches
        : row.kind === "message"
          ? (row.forkThreadRows ?? [])
          : [];
    let placed = false;
    for (const item of items) {
      if (item.kind !== "launch" || item.mergeOnly === true) continue;
      const ref = launchThreadRef(item.launch, activeEnvironmentId);
      if (ref === null) continue;
      lines.push(`${ref.environmentId}\t${ref.threadId}\t${list}\t${row.id}\t${item.id}`);
      placed = true;
    }
    // A question or approval's report, where its card is drawn: a "needs you" card can stand there.
    if (row.kind === "work") {
      for (const entry of row.groupedEntries) {
        const report = forkWorkReportOfWorkEntry(entry);
        if (report?.requestKind == null || report.threadId === null) continue;
        lines.push(
          `${ASK_PLACE}\t${report.threadId}\t${list}\t${report.key}\t${report.requestKind}`,
        );
        placed = true;
      }
    }
    if (placed) list += 1;
  }
  return lines.join("\n");
}

/** Marks a places-key line as a request report's place, not a thread row's. */
const ASK_PLACE = "ask";

/** forkMergeCardPlacesKey read back, the latest place of each: every thread's row, where its card
    goes, and every request report's, by its thread's id (a report names no environment). */
export function readForkPlaces(placesKey: string): {
  readonly rows: ReadonlyArray<ForkThreadRowPlace>;
  readonly asks: ReadonlyMap<string, ForkAskPlace>;
} {
  const rows = new Map<string, ForkThreadRowPlace>();
  const asks = new Map<string, ForkAskPlace>();
  for (const line of placesKey.split("\n")) {
    const fields = line.split("\t");
    if (fields[0] === ASK_PLACE) {
      const [, threadId, list, reportKey, kind] = fields;
      if (threadId === undefined || reportKey === undefined) continue;
      if (kind !== "question" && kind !== "approval") continue;
      asks.set(threadId, { list: Number(list), reportKey, kind });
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
  return { rows: [...rows.values()], asks };
}

/** A request report's place: the report (its key) and the list it counts as. */
interface ForkAskPlace {
  readonly list: number;
  readonly reportKey: string;
  readonly kind: "question" | "approval";
}

export type ForkNeedsYouCardLine =
  | {
      readonly kind: "ask";
      readonly threadRef: ScopedThreadRef;
      readonly requestId: RuntimeRequestId;
      readonly request: "question" | "approval";
      readonly since: string;
    }
  | ({ readonly kind: "ready" } & ForkMergeCardLine);

/** Plain data, compared by value, as PlacedForkMergeCard is. */
export interface PlacedForkNeedsYouCard {
  readonly kind: "needs-you";
  readonly lines: ReadonlyArray<ForkNeedsYouCardLine>;
  /** The ready lines in merge order, when one Merge all can take them all. */
  readonly mergeAll: ReadonlyArray<ForkMergeCardLine> | null;
  /** Where it stands: the latest of its threads' rows, or of their open requests' reports. */
  readonly anchor:
    | { readonly kind: "row"; readonly listId: string; readonly rowId: string }
    | { readonly kind: "report"; readonly reportKey: string };
}

export interface ForkTimelineCards {
  readonly merge: ReadonlyArray<PlacedForkMergeCard>;
  readonly needsYou: PlacedForkNeedsYouCard | null;
}

/** What stays put while the owner answers a question (forkAnsweringHold): the "needs you" card's
    lines and place, or, at null, that nothing stacks. What its lines say stays live. */
export type ForkHeldCards = Pick<ForkTimelineCards, "needsYou">;

type PlaceableThread = ForkNeedsYouThread &
  ForkThreadRowPlace & {
    readonly latestRunId: RunId | null;
    /** Its open request's report place, when that request is the one it waits on. */
    readonly askPlace: ForkAskPlace | null;
  };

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
  { needsYou }: ForkHeldCards,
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
    if (line.kind === "ask") return line;
    const thread = inStack.get(scopedThreadKey(line.threadRef));
    const link = thread?.pullRequests.find(({ url }) => url === line.pr.url);
    if (thread === undefined || link === undefined) return { ...line, stage: { kind: "open" } };
    const stage = forkMergeStage(link, null, thread.busy);
    const offered = stage.kind !== "ready" || thread.readyCard?.url === link.url;
    return {
      kind: "ready",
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

/** The merge cards and the "needs you" card among the loaded threads, given in place order. */
export function placeForkTimelineCards(
  threads: ReadonlyArray<PlaceableThread>,
  held: ForkHeldCards | null = null,
): ForkTimelineCards {
  if (held !== null) return placeHeldCards(threads, held);
  const { mergeCards, needsYou } = forkNeedsYouCards(threads);
  const merge = placeCards(threads, mergeCards);
  if (needsYou === null) return { merge, needsYou: null };
  // The latest place of any of its threads, an ask's report before a row on a tie.
  const { anchor } = needsYou.lines
    .flatMap(({ kind, thread }) => {
      const { listId, rowId } = thread;
      const row = { list: thread.list, anchor: { kind: "row", listId, rowId } as const };
      const report = kind === "ask" ? thread.askPlace : null;
      if (report === null) return [row];
      const at = { kind: "report", reportKey: report.reportKey } as const;
      return [{ list: report.list, anchor: at }, row];
    })
    .reduce((latest, place) => (place.list > latest.list ? place : latest));
  return {
    merge,
    needsYou: {
      kind: "needs-you",
      anchor,
      mergeAll: needsYou.mergeAll?.lines.map(placedLineOf) ?? null,
      lines: needsYou.lines.map((line): ForkNeedsYouCardLine => {
        if (line.kind === "ready") return { kind: "ready", ...placedLineOf(line) };
        return {
          kind: "ask",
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
        stage,
        latestRunId: thread.latestRunId,
      })),
    };
  });
}

/** What a row list draws: a merge or "needs you" card, the list's one merge strip, a thread's own
    row, or only the next steps a merged thread offers. */
type ForkThreadRowItem =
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
  | { readonly kind: "row" | "offer"; readonly id: string; readonly row: ForkThreadRow };

/** Whether a merge falls in a reply's window. One with no known time counts as the latest. */
function mergedWithin(mergedAt: string | null, { after, until }: ForkMergeWindow): boolean {
  const at = mergedAt === null ? Number.NaN : Date.parse(mergedAt);
  if (Number.isNaN(at)) return until === null;
  return (after === null || at > Date.parse(after)) && (until === null || at <= Date.parse(until));
}

/** A reply's thread rows as drawn, in the timeline row `listId`. A carded thread's rows give way to
    its card; a held "needs you" card stays in its list when its anchor row moves on. A merged thread
    is a line of the strip at the list's first merge, under the first reply about it after the merge,
    even while in the "needs you" card; its offer goes under the latest reply, unless in that card. */
export function forkThreadRowItems(
  listId: string,
  rows: ReadonlyArray<ForkThreadRow>,
  { merge, needsYou }: ForkTimelineCards,
  mergedThreads: ReadonlyArray<MergedThread>,
  activeEnvironmentId: EnvironmentId,
): ReadonlyArray<ForkThreadRowItem> {
  const cardOf = new Map<string, PlacedForkMergeCard>();
  for (const card of merge) {
    for (const line of card.lines) cardOf.set(scopedThreadKey(line.threadRef), card);
  }
  const mergedOf = new Map(mergedThreads.map((thread) => [thread.key, thread]));
  const stacked = new Set(needsYou?.lines.map((line) => scopedThreadKey(line.threadRef)) ?? []);
  const items: ForkThreadRowItem[] = [];
  // By thread, since a replayed launch call gives one thread two rows.
  const strip = new Map<string, ScopedThreadRef>();
  let stripAt: { readonly index: number; readonly id: string } | null = null;
  for (const row of rows) {
    const { id } = row;
    const launch = row.kind === "launch" ? row : null;
    const ref = forkThreadRowRef(row, activeEnvironmentId);
    const key = ref === null ? null : scopedThreadKey(ref);
    const card = launch === null || key === null ? undefined : cardOf.get(key);
    const merged = key === null ? undefined : mergedOf.get(key);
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
    } else if (ref !== null && key !== null && merged !== undefined) {
      const mergeWindow = launch?.mergeWindow;
      if (mergeWindow === undefined || mergedWithin(merged.mergedAt, mergeWindow)) {
        stripAt ??= { index: items.length, id };
        strip.set(key, ref);
      }
      if (merged.offers && !inStack && launch?.mergeOnly !== true) {
        items.push({ kind: "offer", id: `offer:${id}`, row });
      }
    } else if (!inStack && launch?.mergeOnly !== true) {
      items.push({ kind: "row", id, row });
    }
  }
  if (stripAt !== null) {
    const threadRefs = [...strip.values()];
    items.splice(stripAt.index, 0, { kind: "strip", id: stripAt.id, threadRefs });
  }
  return items;
}

const NO_CARDS: ForkTimelineCards = { merge: [], needsYou: null };

export interface ForkTimelinePlaces {
  /** forkMergeCardPlacesKey */
  readonly placesKey: string;
  /** The conversation answers its threads' questions and approvals in place (a sprint), so they
      can stack in a "needs you" card. */
  readonly inline: boolean;
}

// Keyed by value: Effect compares plain objects structurally.
const timelineCardsAtom = Atom.family(
  (key: ForkTimelinePlaces & { held: ForkHeldCards | null }) => {
    const { placesKey, inline, held } = key;
    const { rows, asks } = readForkPlaces(placesKey);
    return Atom.make((get) =>
      placeForkTimelineCards(
        rows.flatMap((place) => {
          const shell = get(environmentThreadShells.quietThreadShellAtom(place.ref));
          if (shell === null) return [];
          const live = threadRowLiveState(shell, threadRowTurnOf(resolveThreadListStatus(shell)));
          // Only the request its report shows a card for, still open, waits on the owner here.
          const askPlace = (inline ? asks.get(place.ref.threadId) : undefined) ?? null;
          const pending = shell.source.pendingRuntimeRequest;
          const asked =
            askPlace !== null &&
            pending !== null &&
            forkWorkReportRequestId(askPlace.reportKey, shell.id) === pending.id;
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
      ),
    ).pipe(
      Atom.withEquality<ForkTimelineCards>(Equal.equals),
      Atom.withLabel("fork-timeline-cards"),
    );
  },
);

const EMPTY_ATOM = Atom.make(NO_CARDS);

const cardsAtom = ({ placesKey, inline }: ForkTimelinePlaces, held: ForkHeldCards | null) =>
  placesKey === "" ? EMPTY_ATOM : timelineCardsAtom({ placesKey, inline, held });

/** The cards a timeline shows now, as a hold begins. */
export function readForkTimelineCards(places: ForkTimelinePlaces): ForkHeldCards {
  return { needsYou: appAtomRegistry.get(cardsAtom(places, null)).needsYou };
}

/** The merge cards and the "needs you" card of the timeline around, the latter kept as it was
    while the owner answers a question. */
export function useForkTimelineCards(): ForkTimelineCards {
  const { forkMergeCardPlacesKey: placesKey, forkAnsweringHold: hold } = use(TimelineRowCtx);
  const inline = useForkThreadHost() !== null;
  const held = useSyncExternalStore(hold.subscribe, hold.held);
  return useAtomValue(cardsAtom({ placesKey, inline }, held));
}
