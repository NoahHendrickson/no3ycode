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
import { Atom } from "effect/reactivity";

import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { environmentThreadShells } from "~/state/threads";

import { forkWorkReportOfWorkEntry } from "../forkWorkReports";
import { type ForkAnsweringHold, useForkHeldCards } from "./forkAnsweringHold";
import { readyCardsShown } from "./mergeRequests";
import { type ForkThreadRow, launchThreadRef } from "./threadLaunch.logic";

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

/** Where a launched thread's row sits: its list counts the timeline's row lists in order. */
interface ForkThreadRowPlace {
  readonly ref: ScopedThreadRef;
  readonly list: number;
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
      const ref = item.kind === "launch" ? launchThreadRef(item.launch, activeEnvironmentId) : null;
      if (ref === null) continue;
      lines.push(`${ref.environmentId}\t${ref.threadId}\t${list}\t${item.id}`);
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
    const [environmentId, threadId, list, rowId] = fields;
    if (environmentId === undefined || threadId === undefined || rowId === undefined) continue;
    const ref = scopeThreadRef(EnvironmentId.make(environmentId), ThreadId.make(threadId));
    const key = scopedThreadKey(ref);
    rows.delete(key);
    rows.set(key, { ref, list: Number(list), rowId });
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
    | { readonly kind: "row"; readonly rowId: string }
    | { readonly kind: "report"; readonly reportKey: string };
}

export interface ForkTimelineCards {
  readonly merge: ReadonlyArray<PlacedForkMergeCard>;
  readonly needsYou: PlacedForkNeedsYouCard | null;
}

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

/** The merge cards and the "needs you" card among the loaded threads, given in place order. */
export function placeForkTimelineCards(threads: ReadonlyArray<PlaceableThread>): ForkTimelineCards {
  const { mergeCards, needsYou } = forkNeedsYouCards(threads);
  const merge = placeCards(threads, mergeCards);
  if (needsYou === null) return { merge, needsYou: null };
  // The latest place of any of its threads, an ask's report before a row on a tie.
  const { anchor } = needsYou.lines
    .flatMap(({ kind, thread }) => {
      const row = { list: thread.list, anchor: { kind: "row", rowId: thread.rowId } as const };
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

/** A row list with its cards in: a carded thread's rows give way, and the card takes the place of
    its anchor row. A "needs you" card takes in its threads the same way. */
export function substituteTimelineCards(
  rows: ReadonlyArray<ForkThreadRow>,
  { merge, needsYou }: ForkTimelineCards,
  activeEnvironmentId: EnvironmentId,
): ReadonlyArray<SubstitutedRow> {
  const cardOf = new Map<string, PlacedForkMergeCard>();
  for (const card of merge) {
    for (const line of card.lines) cardOf.set(scopedThreadKey(line.threadRef), card);
  }
  const stacked = new Set(needsYou?.lines.map((line) => scopedThreadKey(line.threadRef)) ?? []);
  return rows.flatMap((row): SubstitutedRow[] => {
    const ref = row.kind === "launch" ? launchThreadRef(row.launch, activeEnvironmentId) : null;
    const key = ref === null ? null : scopedThreadKey(ref);
    if (needsYou !== null && key !== null && stacked.has(key)) {
      const here = needsYou.anchor.kind === "row" && needsYou.anchor.rowId === row.id;
      return here ? [{ row, card: needsYou }] : [];
    }
    const card = key === null ? undefined : cardOf.get(key);
    if (card === undefined) return [{ row, card: null }];
    return card.anchorRowId === row.id ? [{ row, card }] : [];
  });
}

export interface SubstitutedRow {
  readonly row: ForkThreadRow;
  readonly card: PlacedForkMergeCard | PlacedForkNeedsYouCard | null;
}

const NO_CARDS: ForkTimelineCards = { merge: [], needsYou: null };

/** `inline`: the conversation answers its threads' questions and approvals in place (a sprint),
    so they can stack in a "needs you" card. */
const timelineCardsAtom = Atom.family((key: string) => {
  const inline = key.startsWith("1");
  const placesKey = key.slice(2);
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
    ),
  ).pipe(Atom.withEquality<ForkTimelineCards>(Equal.equals), Atom.withLabel("fork-timeline-cards"));
});

const EMPTY_ATOM = Atom.make(NO_CARDS);

/** The merge cards and the "needs you" card of the timeline whose launched rows and request
    reports `placesKey` lists (forkMergeCardPlacesKey); while the owner answers one, as they were. */
export function useForkTimelineCards(
  placesKey: string,
  inline: boolean,
  hold: ForkAnsweringHold,
): ForkTimelineCards {
  const held = useForkHeldCards(hold);
  const live = useAtomValue(
    placesKey === "" ? EMPTY_ATOM : timelineCardsAtom(`${inline ? 1 : 0}\n${placesKey}`),
  );
  return held ?? live;
}
