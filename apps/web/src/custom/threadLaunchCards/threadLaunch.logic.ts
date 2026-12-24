/**
 * Where `t3_thread_launch` rows and finished work reports sit in the web timeline — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Reading a launch from its tool call is
 * client-runtime forkThreadLaunches; a row's live read of its thread (PR stage, ready to merge) is
 * client-runtime forkThreadRowLiveState. Both are shared with iOS.
 */
import {
  type ForkThreadLaunch,
  forkThreadLaunchesEqual,
  linkedThreadIds,
  type MessageText,
} from "@t3tools/client-runtime/fork-thread-launches";
import type { ForkWorkReport } from "@t3tools/client-runtime/fork-work-reports";
import { forkThreadReports } from "@t3tools/client-runtime/fork-quiet-transcript";
import {
  type ForkMergeWindow,
  forkMergeWindows,
  forkRepliesAbout,
  type ForkReplyPlace,
} from "@t3tools/client-runtime/fork-timeline-cards";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId, RunId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import {
  type MessagesTimelineRow,
  timelineEntryRunId,
} from "~/components/chat/MessagesTimeline.logic";
import type { TimelineEntry } from "~/session-logic";

import { readTimelineEntry } from "../bots/quietBotWakes";
import { forkReportOfWorkEntry, forkWorkReportOfWorkEntry } from "../forkWorkReports";
import { isForkLiveRow, trailsForkLiveRow } from "../forkWorkingRowLast";
import type { ForkThreadHost } from "./forkThreadHost";

const launchedIdsByEntries = new WeakMap<ReadonlyArray<TimelineEntry>, ReadonlySet<ThreadId>>();

/** The threads a launch row in these entries started, once per entries array. */
export function forkLaunchedThreadIds(
  entries: ReadonlyArray<TimelineEntry>,
): ReadonlySet<ThreadId> {
  let ids = launchedIdsByEntries.get(entries);
  if (ids === undefined) {
    const found = new Set<ThreadId>();
    for (const entry of entries) {
      if (entry.kind === "fork-thread-launch" && entry.launch.threadId !== null) {
        found.add(entry.launch.threadId);
      }
    }
    ids = found;
    launchedIdsByEntries.set(entries, ids);
  }
  return ids;
}

type LaunchRow = Extract<MessagesTimelineRow, { kind: "fork-thread-launch" }>;

/** Puts each launch after the steps of its run that follow it directly. Its row moves away from
    them (placeThreadRowsUnderReplies, placeRowsAtRunEnds), so they stay the one group they were
    while the turn ran. */
export function launchesAfterSteps(
  entries: ReadonlyArray<TimelineEntry>,
): ReadonlyArray<TimelineEntry> {
  const ordered: TimelineEntry[] = [];
  let launches: TimelineEntry[] = [];
  let runId: RunId | null = null;
  for (const entry of entries) {
    const launch = entry.kind === "fork-thread-launch" && entry.runId !== null;
    if ((!launch && entry.kind !== "work") || timelineEntryRunId(entry) !== runId) {
      ordered.push(...launches);
      launches = [];
      runId = timelineEntryRunId(entry);
    }
    (launch ? launches : ordered).push(entry);
  }
  return [...ordered, ...launches];
}

/** The run whose launches wait under the working line: the one at work, and one whose turn ended
    without a reply until it settles. */
export function liveLaunchRunId(
  unsettledRunId: RunId | null,
  turnEnded: boolean,
  entries: ReadonlyArray<TimelineEntry>,
  stoppedAtWork: ReadonlySet<RunId>,
): RunId | null {
  if (!turnEnded || unsettledRunId === null || stoppedAtWork.has(unsettledRunId)) {
    return unsettledRunId;
  }
  const replied = (entry: TimelineEntry) =>
    entry.kind === "message" && timelineEntryRunId(entry) === unsettledRunId;
  return entries.some(replied) ? null : unsettledRunId;
}

/** Takes the live run's launches out of its steps, which then stay one group, as one row for
    under the working line; the same entries when there are none. */
export function splitLiveLaunches(
  entries: ReadonlyArray<TimelineEntry>,
  liveRunId: RunId | null,
): { readonly entries: ReadonlyArray<TimelineEntry>; readonly liveRow: LaunchRow | null } {
  if (liveRunId === null) return { entries, liveRow: null };
  type LaunchEntry = Extract<TimelineEntry, { kind: "fork-thread-launch" }>;
  const isLive = (entry: TimelineEntry): entry is LaunchEntry =>
    entry.kind === "fork-thread-launch" && entry.runId === liveRunId;
  const live = entries.filter(isLive);
  const first = live[0];
  if (first === undefined) return { entries, liveRow: null };
  return {
    entries: entries.filter((entry) => !isLive(entry)),
    liveRow: {
      kind: "fork-thread-launch",
      id: first.id,
      createdAt: first.createdAt,
      runId: liveRunId,
      launches: oncePerThread(live.map(({ id, launch }) => ({ kind: "launch", id, launch }))),
      live: true,
    },
  };
}

export interface ForkLaunchedThreads {
  /** Reports that draw no row, since their thread's launch row, or its latest finished report
      when no launch is loaded, already shows it. */
  readonly hiddenReportIds: ReadonlySet<string>;
  /** Each hidden-report wake run's launched threads, which can pull their launch row down. */
  readonly reportThreadsByRun: ReadonlyMap<RunId, ReadonlySet<ThreadId>>;
  /** Runs where a kept request report already draws a thread inline, so that run never pulls its
      launch row too (even if the wake's reply links its chip). */
  readonly inlineThreadsByRun: ReadonlyMap<RunId, ReadonlySet<ThreadId>>;
}

function addRunThread(
  map: Map<RunId, Set<ThreadId>>,
  runId: RunId | null | undefined,
  threadId: ThreadId,
) {
  if (runId == null) return;
  let threads = map.get(runId);
  if (threads === undefined) {
    threads = new Set();
    map.set(runId, threads);
  }
  threads.add(threadId);
}

/** A thread's row shows once, under the latest reply about it, and reads its status live there,
    so a later report of that thread draws no row, and without its launch loaded only its latest
    finished report does; a question or approval keeps its card where the conversation answers
    inline. The entries stay: a report notice starts its wake's turn. */
export function forkLaunchedThreads(
  entries: ReadonlyArray<TimelineEntry>,
  keepRequestReports: boolean,
): ForkLaunchedThreads {
  const hiddenReportIds = new Set<string>();
  const reportThreadsByRun = new Map<RunId, Set<ThreadId>>();
  const inlineThreadsByRun = new Map<RunId, Set<ThreadId>>();
  const latestUnlaunched = new Map<string, string>();
  const reads = (entry: TimelineEntry) => readTimelineEntry(entry, () => false);
  for (const { entry, runId, report, threadId, launchedThreadId } of forkThreadReports(
    entries,
    reads,
  )) {
    if (launchedThreadId === null) {
      if (threadId === null || report.requestKind !== null) continue;
      const key = JSON.stringify([report.environmentId, threadId]);
      const earlier = latestUnlaunched.get(key);
      if (earlier !== undefined) hiddenReportIds.add(earlier);
      latestUnlaunched.set(key, entry.id);
      continue;
    }
    // A question or approval answered inline draws the thread in its own wake already.
    if (keepRequestReports && report.requestKind !== null) {
      addRunThread(inlineThreadsByRun, runId, launchedThreadId);
      continue;
    }
    hiddenReportIds.add(entry.id);
    addRunThread(reportThreadsByRun, runId, launchedThreadId);
  }
  return { hiddenReportIds, reportThreadsByRun, inlineThreadsByRun };
}

/** Before grouping, every launch row carries the single `t3_thread_launch` call it came from. */
function launchThreadId(row: LaunchRow): ThreadId | null {
  return row.launches[0]!.launch.threadId;
}

/** A thread's hooked row inside a reply: a launch from the turn, or a finished work report.
    `linked` when the reply's text links the thread, so the link stands for it there. */
export type ForkThreadRow =
  | {
      readonly kind: "launch";
      readonly id: string;
      readonly launch: ForkThreadLaunch;
      readonly linked?: boolean;
      /** Set when several replies are about the thread. */
      readonly mergeWindow?: ForkMergeWindow;
      /** An earlier reply about the thread, whose row has moved on: it draws only a merge strip. */
      readonly mergeOnly?: boolean;
    }
  | {
      readonly kind: "report";
      readonly id: string;
      readonly report: ForkWorkReport;
      /** The notice's words, shown when its thread is not on this machine's list. */
      readonly label: string;
      readonly linked?: boolean;
    };

type WorkRow = Extract<MessagesTimelineRow, { kind: "work" }>;

/** A work row's finished reports, all from one run, when it holds nothing else. A question or
    approval report is its card, which placeRowsAtRunEnds places. */
function finishedReports(row: WorkRow): { runId: RunId; reports: ForkThreadRow[] } | null {
  const runId = row.groupedEntries[0]?.runId;
  if (runId == null) return null;
  const reports: ForkThreadRow[] = [];
  for (const entry of row.groupedEntries) {
    const report = entry.runId === runId ? forkWorkReportOfWorkEntry(entry) : null;
    if (report === null || report.requestKind !== null) return null;
    reports.push({ kind: "report", id: entry.id, report, label: entry.label });
  }
  return { runId, reports };
}

/** Work after a steer folds under `<run>:steer:<message>`, which deriveTurnFolds makes. */
function turnFoldOwnRunId(foldRunId: RunId): RunId {
  return RunId.make(foldRunId.split(":steer:")[0]!);
}

/** The run a row belongs to; undefined for a kind that names none. */
function rowRunId(row: MessagesTimelineRow): RunId | null | undefined {
  switch (row.kind) {
    case "message":
    case "assistant-meta":
      return row.message.runId;
    case "work":
      return row.groupedEntries[0]?.runId;
    case "turn-fold":
      return turnFoldOwnRunId(row.runId);
    case "work-toggle":
    case "attempt-fold":
    case "fork-thread-launch":
      return row.runId;
    case "event":
      return row.projectedItem.item.runId;
    default:
      return undefined;
  }
}

/** Each run's last row above its live activity row. */
function lastRowOfRuns(
  rows: ReadonlyArray<MessagesTimelineRow>,
  timelineEntries: ReadonlyArray<TimelineEntry>,
): ReadonlyMap<RunId, number> {
  // These rows leave out the run their entries name.
  const outputRuns = new Map<string, RunId | null>();
  for (const entry of timelineEntries) {
    if (entry.kind === "html-render" || entry.kind === "sent-message" || entry.kind === "mcp-app") {
      outputRuns.set(entry.id, entry.runId);
    }
  }
  const lastOfRun = new Map<RunId, number>();
  let runId: RunId | null | undefined;
  let inLiveGroup = false;
  rows.forEach((row, index) => {
    inLiveGroup = isForkLiveRow(row) || (inLiveGroup && trailsForkLiveRow(row));
    // Viewed images follow the tool group that opened them.
    if (row.kind === "proposed-plan") runId = row.proposedPlan.runId;
    else if (row.kind !== "viewed-images") runId = rowRunId(row) ?? outputRuns.get(row.id);
    if (runId != null && !inLiveGroup) lastOfRun.set(runId, index);
  });
  return lastOfRun;
}

/** The reply a quiet wake's report joins: the latest one before it, when only that reply's own
    rows and other quiet wakes' reports lie between; -1 when another turn does. */
function replyBeforeQuietReport(
  rows: ReadonlyArray<MessagesTimelineRow>,
  index: number,
  quietRunIds: ReadonlySet<RunId>,
): number {
  let between: RunId | undefined;
  for (let at = index - 1; at >= 0; at -= 1) {
    const row = rows[at]!;
    const runId = rowRunId(row);
    if (row.kind === "message") {
      const own = runId != null && (between === undefined || between === runId);
      return row.message.role === "assistant" && own ? at : -1;
    }
    if (runId == null) return -1;
    if (quietRunIds.has(runId)) continue;
    if (between !== undefined && between !== runId) return -1;
    between = runId;
  }
  return -1;
}

/** The key a reply shows a thread once by. An older server's report names its thread only in a
    key that also holds the run, so its reports of one thread each keep a row. */
function forkThreadRowKey(row: ForkThreadRow): string {
  return row.kind === "launch"
    ? JSON.stringify([row.launch.environmentId, row.launch.threadId ?? row.id])
    : JSON.stringify([row.report.environmentId, row.report.threadId ?? row.report.key]);
}

/** A thread's first launch; a retry of a call that did start names the same thread. */
function oncePerThread(launches: LaunchRow["launches"]): LaunchRow["launches"] {
  const keys = launches.map(forkThreadRowKey);
  return launches.filter((_, index) => keys.indexOf(keys[index]!) === index);
}

/** Runs stopped while still at work, whose last message was narration rather than a reply. */
export function runsStoppedAtWork(entries: ReadonlyArray<TimelineEntry>): ReadonlySet<RunId> {
  const atWork = new Set<RunId>();
  const stopped = new Set<RunId>();
  for (const entry of entries) {
    if (entry.kind === "event") {
      const { runId, type } = entry.projectedItem.item;
      if (type !== "run_interrupt_request" && type !== "run_interrupt_result") continue;
      if (runId !== null && atWork.has(runId)) stopped.add(runId);
      continue;
    }
    const runId = timelineEntryRunId(entry);
    if (runId === null) continue;
    if (entry.kind === "message") {
      atWork.delete(runId);
      // A provider can answer past a stop request.
      stopped.delete(runId);
    } else atWork.add(runId);
  }
  return stopped;
}

/** Hangs thread rows in replies above their actions, once per thread: a launch on its turn's last
    reply or a later settled one about its thread, a finished report on its settled wake's reply or
    the one before a quiet wake. The rest stay put. Earlier replies about a launched thread keep a
    merge-only row. */
export function placeThreadRowsUnderReplies(
  rows: ReadonlyArray<MessagesTimelineRow>,
  launched: ForkLaunchedThreads,
  quietRunIds: ReadonlySet<RunId>,
  liveRunId: RunId | null,
  stoppedAtWork: ReadonlySet<RunId>,
): MessagesTimelineRow[] {
  const launchedThreadIds = new Set<ThreadId>();
  const replyByRun = new Map<
    RunId,
    {
      readonly index: number;
      readonly message: MessageText & { readonly createdAt: string };
      readonly settled: boolean;
    }
  >();
  rows.forEach((row, index) => {
    if (row.kind === "fork-thread-launch") {
      const threadId = launchThreadId(row);
      if (threadId !== null) launchedThreadIds.add(threadId);
    } else if (
      row.kind === "message" &&
      row.message.role === "assistant" &&
      row.message.runId != null
    ) {
      // Delete first so iteration stays in ascending reply-index order across runs.
      replyByRun.delete(row.message.runId);
      replyByRun.set(row.message.runId, {
        index,
        message: row.message,
        settled: !row.assistantCopyStreaming,
      });
    }
  });
  // The settled replies about each launched thread, in order.
  const repliesAbout = forkRepliesAbout(
    // Wait until a later turn settles so mid-turn narration cannot pull a row back and forth.
    [...replyByRun].flatMap(([runId, { index, message, settled }]) =>
      settled ? [{ runId, index, message, createdAt: message.createdAt }] : [],
    ),
    { ...launched, launched: launchedThreadIds },
  );
  // The rows that move into replies, and what each reply gets of them, in row order.
  const moved = new Set<number>();
  const moves: Array<{ readonly reply: number; readonly items: ReadonlyArray<ForkThreadRow> }> = [];
  rows.forEach((row, rowIndex) => {
    if (row.kind === "fork-thread-launch") {
      const threadId = launchThreadId(row);
      const lastWords = row.runId === null ? undefined : replyByRun.get(row.runId);
      // A turn stopped at work gave no reply: its last words only bound where a later one counts.
      const ownReply = row.runId !== null && stoppedAtWork.has(row.runId) ? undefined : lastWords;
      const later = (threadId === null ? undefined : repliesAbout.get(threadId))?.filter(
        ({ index }) => index >= rowIndex && (lastWords === undefined || index > lastWords.index),
      );
      const replies: ForkReplyPlace[] = [
        ...(ownReply === undefined
          ? []
          : [{ index: ownReply.index, createdAt: ownReply.message.createdAt }]),
        ...(later ?? []),
      ];
      if (replies.length === 0) return;
      moved.add(rowIndex);
      forkMergeWindows(replies).forEach((merge, at) => {
        moves.push({
          reply: replies[at]!.index,
          items: row.launches.map((item) => ({ ...item, ...merge })),
        });
      });
      return;
    }
    if (row.kind !== "work") return;
    const found = finishedReports(row);
    if (found === null) return;
    const own = replyByRun.get(found.runId);
    const reply =
      own !== undefined
        ? own.settled && found.runId !== liveRunId
          ? own.index
          : -1
        : quietRunIds.has(found.runId)
          ? replyBeforeQuietReport(rows, rowIndex, quietRunIds)
          : -1;
    if (reply < 0) return;
    moved.add(rowIndex);
    moves.push({ reply, items: found.reports });
  });
  const threadRowsAt = new Map<number, ForkThreadRow[]>();
  const shownAt = new Map<number, Set<string>>();
  for (const { reply, items } of moves) {
    const list = threadRowsAt.get(reply) ?? [];
    const shown = shownAt.get(reply) ?? new Set<string>();
    const replyRow = rows[reply];
    const links = replyRow?.kind === "message" ? linkedThreadIds(replyRow.message) : undefined;
    for (const item of items) {
      const key = forkThreadRowKey(item);
      if (shown.has(key)) continue;
      shown.add(key);
      const threadId = item.kind === "launch" ? item.launch.threadId : item.report.threadId;
      list.push(
        threadId !== null && links?.has(threadId) === true ? { ...item, linked: true } : item,
      );
    }
    threadRowsAt.set(reply, list);
    shownAt.set(reply, shown);
  }
  return rows.flatMap((row, index) => {
    if (moved.has(index)) return [];
    const forkThreadRows = threadRowsAt.get(index);
    return row.kind === "message" && forkThreadRows !== undefined
      ? { ...row, forkThreadRows }
      : row;
  });
}

/** What waits for the end of its run: launches with no reply to hang under, in one row, then,
    where the host answers a question or approval inline, its card, so everything the wake says
    reads first. The live activity row and its open details stay below them. */
export function placeRowsAtRunEnds(
  rows: MessagesTimelineRow[],
  host: Pick<ForkThreadHost, "delegatedQuestionOf"> | null,
  timelineEntries: ReadonlyArray<TimelineEntry>,
): MessagesTimelineRow[] {
  const isCard = (row: MessagesTimelineRow) =>
    host !== null &&
    row.kind === "work" &&
    row.groupedEntries[0] !== undefined &&
    forkReportOfWorkEntry(row.groupedEntries[0], host)?.requestKind != null;
  const moved = new Set(
    rows.filter(
      (row) => (row.kind === "fork-thread-launch" || isCard(row)) && rowRunId(row) != null,
    ),
  );
  if (moved.size === 0) return rows;
  const lastOfRun = lastRowOfRuns(rows, timelineEntries);
  const launchesAfter = new Map<number, LaunchRow>();
  const cardsAfter = new Map<number, MessagesTimelineRow[]>();
  for (const row of moved) {
    const at = lastOfRun.get(rowRunId(row)!)!;
    if (row.kind === "fork-thread-launch") {
      const launches = [...(launchesAfter.get(at)?.launches ?? []), ...row.launches];
      launchesAfter.set(at, {
        ...(launchesAfter.get(at) ?? row),
        launches: oncePerThread(launches),
      });
    } else cardsAfter.set(at, [...(cardsAfter.get(at) ?? []), row]);
  }
  return rows.flatMap((row, index) => [
    ...(moved.has(row) ? [] : [row]),
    ...(launchesAfter.has(index) ? [launchesAfter.get(index)!] : []),
    ...(cardsAfter.get(index) ?? []),
  ]);
}

/** The thread a launch row opens, scoped to its machine; null while its launch is pending. */
export function launchThreadRef(
  launch: ForkThreadLaunch,
  activeEnvironmentId: EnvironmentId,
): ScopedThreadRef | null {
  return launch.threadId === null
    ? null
    : scopeThreadRef(launch.environmentId ?? activeEnvironmentId, launch.threadId);
}

/** The thread a row is about, once known. A report from an older server that names its thread only
    in its key has none. */
export function forkThreadRowRef(
  row: ForkThreadRow,
  activeEnvironmentId: EnvironmentId,
): ScopedThreadRef | null {
  if (row.kind === "launch") return launchThreadRef(row.launch, activeEnvironmentId);
  return row.report.threadId === null
    ? null
    : scopeThreadRef(row.report.environmentId ?? activeEnvironmentId, row.report.threadId);
}

export function forkThreadRowListsEqual(
  a: ReadonlyArray<ForkThreadRow> | undefined,
  b: ReadonlyArray<ForkThreadRow> | undefined,
): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined || a.length !== b.length) return false;
  return a.every((row, index) => {
    const other = b[index];
    if (other === undefined || row.id !== other.id || row.linked !== other.linked) return false;
    if (row.kind === "launch") {
      return (
        other.kind === "launch" &&
        row.mergeOnly === other.mergeOnly &&
        row.mergeWindow?.after === other.mergeWindow?.after &&
        row.mergeWindow?.until === other.mergeWindow?.until &&
        forkThreadLaunchesEqual(row.launch, other.launch)
      );
    }
    return (
      other.kind === "report" &&
      row.label === other.label &&
      row.report.key === other.report.key &&
      row.report.environmentId === other.report.environmentId &&
      row.report.threadId === other.report.threadId
    );
  });
}
