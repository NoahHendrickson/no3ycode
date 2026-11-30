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
import {
  type ForkWorkReport,
  forkWorkReportThreadId,
} from "@t3tools/client-runtime/fork-work-reports";
import type { ThreadRowTurn } from "@t3tools/client-runtime/fork-thread-row-live-state";
import type { RunId, ThreadId } from "@t3tools/contracts";

import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import type { SidebarThreadStatus } from "~/components/Sidebar.logic";
import type { TimelineEntry } from "~/session-logic";

import { forkWorkReportOfEntry, forkWorkReportOfWorkEntry } from "../forkWorkReports";

/** A sidebar status as the shared row read (threadRowLiveState) takes it. */
export function threadRowTurnOf(status: SidebarThreadStatus | null): ThreadRowTurn {
  return { settled: status === "ready", waiting: status === "waiting" };
}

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

/** Drops the launches of the run still answering, so its steps stay one group and its rows show
    with its reply; the same array when there are none. */
export function withoutHeldLaunches(
  entries: ReadonlyArray<TimelineEntry>,
  answeringRunId: RunId | null,
): ReadonlyArray<TimelineEntry> {
  if (answeringRunId === null) return entries;
  const held = (entry: TimelineEntry) =>
    entry.kind === "fork-thread-launch" && entry.runId === answeringRunId;
  return entries.some(held) ? entries.filter((entry) => !held(entry)) : entries;
}

/** Launches in one row: consecutive in the same run, as the transcript groups subagents. */
function sameLaunchGroup(
  previous: { readonly runId: RunId | null } | undefined,
  next: { readonly runId: RunId | null },
): boolean {
  return previous !== undefined && previous.runId !== null && previous.runId === next.runId;
}

type LaunchRow = Extract<MessagesTimelineRow, { kind: "fork-thread-launch" }>;

/** Each work report in the entries, with the thread it names and the launched thread id when that
    thread was launched here (a launch comes before its reports). */
function* threadReports(entries: ReadonlyArray<TimelineEntry>) {
  const launched = new Set<ThreadId>();
  for (const entry of entries) {
    if (entry.kind === "fork-thread-launch" && entry.launch.threadId !== null) {
      launched.add(entry.launch.threadId);
    }
    if (entry.kind !== "work") continue;
    const report = forkWorkReportOfEntry(entry);
    if (report === null) continue;
    const threadId = report.threadId ?? forkWorkReportThreadId(report.key, launched);
    const launchedThreadId = threadId !== null && launched.has(threadId) ? threadId : null;
    yield { entry, report, threadId, launchedThreadId };
  }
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
  const latestUnlaunched = new Map<ThreadId, string>();
  for (const { entry, report, threadId, launchedThreadId } of threadReports(entries)) {
    if (launchedThreadId === null) {
      if (threadId === null || report.requestKind !== null) continue;
      const earlier = latestUnlaunched.get(threadId);
      if (earlier !== undefined) hiddenReportIds.add(earlier);
      latestUnlaunched.set(threadId, entry.id);
      continue;
    }
    // A question or approval answered inline draws the thread in its own wake already.
    if (keepRequestReports && report.requestKind !== null) {
      addRunThread(inlineThreadsByRun, entry.entry.runId, launchedThreadId);
      continue;
    }
    hiddenReportIds.add(entry.id);
    addRunThread(reportThreadsByRun, entry.entry.runId, launchedThreadId);
  }
  return { hiddenReportIds, reportThreadsByRun, inlineThreadsByRun };
}

/** The finished report that stays when a quiet wake hides it: each thread's latest, as its one
    row, unless the thread shows under its launch here. An older server names the thread only in
    the key, so each of its reports stays. */
export function lastThreadReportIds(entries: ReadonlyArray<TimelineEntry>): ReadonlySet<string> {
  const lastByThread = new Map<string, string>();
  for (const { entry, report, threadId, launchedThreadId } of threadReports(entries)) {
    if (launchedThreadId === null && report.requestKind === null)
      lastByThread.set(threadId ?? report.key, entry.id);
  }
  return new Set(lastByThread.values());
}

/** Before grouping, every launch row carries the single `t3_thread_launch` call it came from. */
function launchThreadId(row: LaunchRow): ThreadId | null {
  return row.launches[0]!.launch.threadId;
}

/** A thread's hooked row inside a reply: a launch from the turn, or a finished work report. */
export type ForkThreadRow =
  | { readonly kind: "launch"; readonly id: string; readonly launch: ForkThreadLaunch }
  | {
      readonly kind: "report";
      readonly id: string;
      readonly report: ForkWorkReport;
      /** The notice's words, shown when its thread is not on this machine's list. */
      readonly label: string;
    };

type WorkRow = Extract<MessagesTimelineRow, { kind: "work" }>;

/** A work row's finished reports, all from one run, when it holds nothing else. A question or
    approval report is its card, which stays where its run starts. */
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

/** The run a row belongs to; undefined for a kind that names none. */
function rowRunId(row: MessagesTimelineRow): RunId | null | undefined {
  switch (row.kind) {
    case "message":
    case "assistant-meta":
      return row.message.runId;
    case "work":
      return row.groupedEntries[0]?.runId;
    case "work-toggle":
    case "turn-fold":
    case "attempt-fold":
    case "fork-thread-launch":
      return row.runId;
    case "event":
      return row.projectedItem.item.runId;
    default:
      return undefined;
  }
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
    ? (row.launch.threadId ?? row.id)
    : (row.report.threadId ?? row.report.key);
}

/** Hangs thread rows in replies above their actions, once per thread: a launch on its turn's last
    reply or a later settled reply about its thread; a finished report on its settled wake's reply
    or, for a quiet wake, the reply before. Rows with no such reply stay put; launch rows come one
    per call, and this is the only place they group. */
export function placeThreadRowsUnderReplies(
  rows: ReadonlyArray<MessagesTimelineRow>,
  launched: ForkLaunchedThreads,
  quietRunIds: ReadonlySet<RunId>,
  liveRunId: RunId | null,
): MessagesTimelineRow[] {
  const launchedThreadIds = new Set<ThreadId>();
  const replyByRun = new Map<
    RunId,
    { readonly index: number; readonly message: MessageText; readonly settled: boolean }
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
  const latestAbout = new Map<ThreadId, { readonly runId: RunId; readonly index: number }>();
  if (launchedThreadIds.size > 0) {
    for (const [runId, { index, message, settled }] of replyByRun) {
      // Wait until a later turn settles so mid-turn narration cannot pull a row back and forth.
      if (!settled) continue;
      const inline = launched.inlineThreadsByRun.get(runId);
      for (const threadId of [
        ...(launched.reportThreadsByRun.get(runId) ?? []),
        ...linkedThreadIds(message),
      ]) {
        if (launchedThreadIds.has(threadId) && !inline?.has(threadId)) {
          latestAbout.set(threadId, { runId, index });
        }
      }
    }
  }
  // Row index → the reply it moves into, with its thread rows; in row order.
  const moves = new Map<number, { readonly reply: number; readonly items: ForkThreadRow[] }>();
  rows.forEach((row, rowIndex) => {
    if (row.kind === "fork-thread-launch") {
      const threadId = launchThreadId(row);
      const later = threadId === null ? undefined : latestAbout.get(threadId);
      const ownReply = row.runId === null ? undefined : replyByRun.get(row.runId);
      const reply =
        later !== undefined &&
        later.index >= rowIndex &&
        (ownReply === undefined || later.index >= ownReply.index)
          ? later.index
          : ownReply?.index;
      if (reply !== undefined) moves.set(rowIndex, { reply, items: [...row.launches] });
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
    if (reply >= 0) moves.set(rowIndex, { reply, items: found.reports });
  });
  const threadRowsAt = new Map<number, ForkThreadRow[]>();
  const shownAt = new Map<number, Set<string>>();
  for (const { reply, items } of moves.values()) {
    const list = threadRowsAt.get(reply) ?? [];
    const shown = shownAt.get(reply) ?? new Set<string>();
    for (const item of items) {
      const key = forkThreadRowKey(item);
      if (shown.has(key)) continue;
      shown.add(key);
      list.push(item);
    }
    threadRowsAt.set(reply, list);
    shownAt.set(reply, shown);
  }
  const out: MessagesTimelineRow[] = [];
  rows.forEach((row, index) => {
    if (moves.has(index)) return;
    if (row.kind === "fork-thread-launch") {
      const previous = out.at(-1);
      if (previous?.kind === "fork-thread-launch" && sameLaunchGroup(previous, row)) {
        out[out.length - 1] = { ...previous, launches: [...previous.launches, ...row.launches] };
      } else {
        out.push(row);
      }
      return;
    }
    const forkThreadRows = threadRowsAt.get(index);
    out.push(
      row.kind === "message" && forkThreadRows !== undefined ? { ...row, forkThreadRows } : row,
    );
  });
  return out;
}

export function forkThreadRowListsEqual(
  a: ReadonlyArray<ForkThreadRow> | undefined,
  b: ReadonlyArray<ForkThreadRow> | undefined,
): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined || a.length !== b.length) return false;
  return a.every((row, index) => {
    const other = b[index];
    if (other === undefined || row.id !== other.id) return false;
    if (row.kind === "launch") {
      return other.kind === "launch" && forkThreadLaunchesEqual(row.launch, other.launch);
    }
    return (
      other.kind === "report" &&
      row.label === other.label &&
      row.report.key === other.report.key &&
      row.report.threadId === other.report.threadId
    );
  });
}
