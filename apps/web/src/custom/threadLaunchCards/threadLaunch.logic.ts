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
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, RunId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";

import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import type { TimelineEntry } from "~/session-logic";

import { readTimelineEntry } from "../bots/quietBotWakes";
import { forkReportOfWorkEntry, forkWorkReportOfWorkEntry } from "../forkWorkReports";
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
  const reads = (entry: TimelineEntry) => readTimelineEntry(entry, () => false);
  for (const { entry, runId, report, threadId, launchedThreadId } of forkThreadReports(
    entries,
    reads,
  )) {
    if (launchedThreadId === null) {
      if (threadId === null || report.requestKind !== null) continue;
      const earlier = latestUnlaunched.get(threadId);
      if (earlier !== undefined) hiddenReportIds.add(earlier);
      latestUnlaunched.set(threadId, entry.id);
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

/** When a thread's merge has to land for this reply to hold its merge strip line: after the reply
    about the thread before this one, up to this one. An open end is null. */
export interface ForkMergeWindow {
  readonly after: string | null;
  readonly until: string | null;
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

/** A reply a thread's row can sit under, by its row index. */
interface ReplyPlace {
  readonly index: number;
  readonly createdAt: string;
}

type WorkRow = Extract<MessagesTimelineRow, { kind: "work" }>;

/** A work row's finished reports, all from one run, when it holds nothing else. A question or
    approval report is its card, which placeRequestCardsAfterReplies places. */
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
    reply or a later settled one about its thread, a finished report on its settled wake's reply or
    the one before a quiet wake; others stay put. Each earlier reply about a launched thread keeps a
    merge-only row, so a merge stays with the reply that told of it. */
export function placeThreadRowsUnderReplies(
  rows: ReadonlyArray<MessagesTimelineRow>,
  launched: ForkLaunchedThreads,
  quietRunIds: ReadonlySet<RunId>,
  liveRunId: RunId | null,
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
  const repliesAbout = new Map<ThreadId, ReplyPlace[]>();
  if (launchedThreadIds.size > 0) {
    for (const [runId, { index, message, settled }] of replyByRun) {
      // Wait until a later turn settles so mid-turn narration cannot pull a row back and forth.
      if (!settled) continue;
      const inline = launched.inlineThreadsByRun.get(runId);
      for (const threadId of new Set([
        ...(launched.reportThreadsByRun.get(runId) ?? []),
        ...linkedThreadIds(message),
      ])) {
        if (!launchedThreadIds.has(threadId) || inline?.has(threadId)) continue;
        const replies = repliesAbout.get(threadId) ?? [];
        replies.push({ index, createdAt: message.createdAt });
        repliesAbout.set(threadId, replies);
      }
    }
  }
  // The rows that move into replies, and what each reply gets of them, in row order.
  const moved = new Set<number>();
  const moves: Array<{ readonly reply: number; readonly items: ReadonlyArray<ForkThreadRow> }> = [];
  rows.forEach((row, rowIndex) => {
    if (row.kind === "fork-thread-launch") {
      const threadId = launchThreadId(row);
      const ownReply = row.runId === null ? undefined : replyByRun.get(row.runId);
      const later = (threadId === null ? undefined : repliesAbout.get(threadId))?.filter(
        ({ index }) => index >= rowIndex && (ownReply === undefined || index > ownReply.index),
      );
      const replies: ReplyPlace[] = [
        ...(ownReply === undefined
          ? []
          : [{ index: ownReply.index, createdAt: ownReply.message.createdAt }]),
        ...(later ?? []),
      ];
      if (replies.length === 0) return;
      moved.add(rowIndex);
      replies.forEach((reply, at) => {
        const last = at === replies.length - 1;
        const mergeWindow = {
          after: replies[at - 1]?.createdAt ?? null,
          until: last ? null : reply.createdAt,
        };
        moves.push({
          reply: reply.index,
          items:
            replies.length === 1
              ? row.launches
              : row.launches.map((item) => ({
                  ...item,
                  mergeWindow,
                  ...(last ? {} : { mergeOnly: true }),
                })),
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
  const out: MessagesTimelineRow[] = [];
  rows.forEach((row, index) => {
    if (moved.has(index)) return;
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

/** A turn's output that names no run; it sits with the rows before it. */
const isUnnamedOutput = (row: MessagesTimelineRow | undefined) =>
  row?.kind === "viewed-images" ||
  row?.kind === "html-render" ||
  row?.kind === "sent-message" ||
  row?.kind === "mcp-app" ||
  row?.kind === "proposed-plan";

/** Where the host answers a question or approval inline, its card comes after everything its wake
    says, so what it asks about reads first. With no reply (a quiet wake, or one still working) the
    card shows all the same; the live activity row and its open details stay below it. */
export function placeRequestCardsAfterReplies(
  rows: MessagesTimelineRow[],
  host: Pick<ForkThreadHost, "delegatedQuestionOf"> | null,
): MessagesTimelineRow[] {
  if (host === null) return rows;
  const cardsByRun = new Map<RunId, { readonly cards: MessagesTimelineRow[]; last: number }>();
  const moved = new Set<MessagesTimelineRow>();
  let inLiveGroup = false;
  rows.forEach((row, index) => {
    const live = row.kind === "thinking" || (row.kind === "work-live" && row.active);
    inLiveGroup = live || (inLiveGroup && row.kind === "work" && row.isExpandedToolGroup === true);
    const runId = rowRunId(row);
    if (runId == null || inLiveGroup) return;
    const found = cardsByRun.get(runId);
    const entry = row.kind === "work" ? row.groupedEntries[0] : undefined;
    if (entry === undefined || forkReportOfWorkEntry(entry, host)?.requestKind == null) {
      if (found !== undefined) found.last = index;
      return;
    }
    moved.add(row);
    if (found === undefined) cardsByRun.set(runId, { cards: [row], last: index });
    else found.cards.push(row);
  });
  if (moved.size === 0) return rows;
  const cardsAfter = new Map<number, MessagesTimelineRow[]>();
  for (const { cards, last } of cardsByRun.values()) {
    let at = last;
    while (isUnnamedOutput(rows[at + 1])) at += 1;
    cardsAfter.set(at, [...(cardsAfter.get(at) ?? []), ...cards]);
  }
  return rows.flatMap((row, index) => [
    ...(moved.has(row) ? [] : [row]),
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
    : scopeThreadRef(activeEnvironmentId, row.report.threadId);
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
      row.report.threadId === other.report.threadId
    );
  });
}
