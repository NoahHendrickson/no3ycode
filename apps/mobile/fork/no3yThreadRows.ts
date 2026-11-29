/**
 * Where a host's thread rows sit in its phone transcript — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. Web's placeThreadRowsUnderReplies runs
 * on web timeline rows, so this ports it onto the mobile feed; mobile shows quiet wakes.
 */
import {
  type ForkThreadLaunch,
  forkThreadLaunchFromToolItem,
  linkedThreadIds,
} from "@t3tools/client-runtime/fork-thread-launches";
import {
  type ForkWorkReport,
  forkWorkReportOf,
  forkWorkReportThreadId,
} from "@t3tools/client-runtime/fork-work-reports";
import { notificationChildThreadId } from "@t3tools/client-runtime/state/thread-execution";
import type { EnvironmentId, RunId, ThreadId } from "@t3tools/contracts";

import type { ThreadFeedActivity, ThreadFeedEntry } from "../src/lib/threadActivity";

/** A thread's hooked row: a launch from the turn, or a work report. */
export type No3yThreadRow =
  | {
      readonly kind: "launch";
      readonly id: string;
      readonly threadId: ThreadId;
      /** Another machine the thread was started on; null for this one. */
      readonly environmentId: EnvironmentId | null;
      readonly title: string | null;
    }
  | {
      readonly kind: "report";
      readonly id: string;
      readonly report: ForkWorkReport;
      /** The notice's words, shown when its thread is not on this machine's list. */
      readonly label: string;
    };

/** Thread rows with no settled reply to hang from, standing in the feed where their turn is. */
export interface No3yThreadRowsFeedEntry {
  readonly type: "no3y-thread-rows";
  readonly id: string;
  readonly createdAt: string;
  readonly runId: RunId | null;
  readonly rows: ReadonlyArray<No3yThreadRow>;
}

type PresentedRow = { readonly type: string; readonly id: string; readonly createdAt: string };
type WithThreadRows<Row> = Row & { readonly no3yThreadRows?: ReadonlyArray<No3yThreadRow> };

interface ReadLaunch {
  readonly id: string;
  readonly runId: RunId | null;
  readonly createdAt: string;
  readonly launch: ForkThreadLaunch & { readonly threadId: ThreadId };
}

interface ReadReport {
  readonly id: string;
  readonly runId: RunId | null;
  readonly createdAt: string;
  readonly report: ForkWorkReport;
  readonly label: string;
  /** The thread a launch here started, which its launch row already shows. */
  readonly launchedThreadId: ThreadId | null;
}

function activityReport(activity: ThreadFeedActivity): ForkWorkReport | null {
  const item = activity.projectedItem.item;
  if (item.type !== "notification") return null;
  // A delegated child's notice is its own row (its question card), never a report.
  if (notificationChildThreadId(item.source) !== undefined) return null;
  return forkWorkReportOf({ id: item.id, summary: item.summary, source: item.source });
}

/** The started launches and the reports in the feed, in feed order. */
function readFeed(feed: ReadonlyArray<ThreadFeedEntry>) {
  const launches: ReadLaunch[] = [];
  const reports: ReadReport[] = [];
  const launched = new Set<ThreadId>();
  for (const entry of feed) {
    if (entry.type !== "activity-group") continue;
    for (const activity of entry.activities) {
      const item = activity.projectedItem.item;
      if (item.type === "dynamic_tool") {
        const launch = forkThreadLaunchFromToolItem(item);
        if (launch?.threadId == null) continue;
        launched.add(launch.threadId);
        launches.push({
          id: item.id,
          runId: item.runId,
          createdAt: activity.createdAt,
          launch: { ...launch, threadId: launch.threadId },
        });
        continue;
      }
      const report = activityReport(activity);
      if (report === null) continue;
      const threadId = report.threadId ?? forkWorkReportThreadId(report.key, launched);
      reports.push({
        id: item.id,
        runId: item.runId,
        createdAt: activity.createdAt,
        report,
        label: item.type === "notification" ? item.summary : activity.summary,
        launchedThreadId: threadId !== null && launched.has(threadId) ? threadId : null,
      });
    }
  }
  return { launches, reports, launched };
}

function rowRunId(row: PresentedRow): RunId | null | undefined {
  if (row.type === "message") {
    return (row as unknown as Extract<ThreadFeedEntry, { type: "message" }>).message.runId;
  }
  return "runId" in row ? (row.runId as RunId | null) : undefined;
}

/** Where a row with no turn of its own in view goes: before the first row after it in time. */
function indexAfter(presented: ReadonlyArray<PresentedRow>, createdAt: string): number {
  const index = presented.findIndex((row) => row.createdAt > createdAt);
  return index === -1 ? presented.length : index;
}

function rowKey(row: No3yThreadRow): string {
  return row.kind === "launch" ? row.threadId : (row.report.threadId ?? row.report.key);
}

function addTo<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

const withoutReportsCache = new WeakMap<object, { ids: ReadonlySet<string>; row: unknown }>();

/** The group without its report notices, the same object while nothing changes. */
function withoutReports<Row extends PresentedRow>(
  row: Row,
  reportIds: ReadonlySet<string>,
): Row | null {
  if (row.type !== "activity-group") return row;
  const group = row as unknown as Extract<ThreadFeedEntry, { type: "activity-group" }>;
  if (!group.activities.some((activity) => reportIds.has(activity.projectedItem.item.id))) {
    return row;
  }
  const activities = group.activities.filter(
    (activity) => !reportIds.has(activity.projectedItem.item.id),
  );
  if (activities.length === 0) return null;
  const cached = withoutReportsCache.get(row);
  if (cached !== undefined && setsEqual(cached.ids, reportIds)) return cached.row as Row;
  const next = { ...row, activities } as Row;
  withoutReportsCache.set(row, { ids: reportIds, row: next });
  return next;
}

function setsEqual(a: ReadonlySet<string>, b: ReadonlySet<string>) {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
}

export function no3yThreadRowListsEqual(
  a: ReadonlyArray<No3yThreadRow> | undefined,
  b: ReadonlyArray<No3yThreadRow> | undefined,
): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined || a.length !== b.length) return false;
  return a.every((row, index) => {
    const other = b[index]!;
    if (row.id !== other.id || row.kind !== other.kind) return false;
    return row.kind === "launch"
      ? other.kind === "launch" && row.title === other.title
      : other.kind === "report" &&
          row.label === other.label &&
          row.report.key === other.report.key &&
          row.report.threadId === other.report.threadId;
  });
}

const attachedCache = new WeakMap<object, { rows: ReadonlyArray<No3yThreadRow>; row: unknown }>();

function withRows<Row extends PresentedRow>(
  row: Row,
  rows: ReadonlyArray<No3yThreadRow>,
): WithThreadRows<Row> {
  const cached = attachedCache.get(row);
  if (cached !== undefined && no3yThreadRowListsEqual(cached.rows, rows)) {
    return cached.row as WithThreadRows<Row>;
  }
  const next = { ...row, no3yThreadRows: rows };
  attachedCache.set(row, { rows, row: next });
  return next;
}

const standingCache = new Map<string, No3yThreadRowsFeedEntry>();

function standing(
  id: string,
  createdAt: string,
  runId: RunId | null,
  rows: ReadonlyArray<No3yThreadRow>,
): No3yThreadRowsFeedEntry {
  const cached = standingCache.get(id);
  if (
    cached !== undefined &&
    cached.createdAt === createdAt &&
    cached.runId === runId &&
    no3yThreadRowListsEqual(cached.rows, rows)
  ) {
    return cached;
  }
  const next: No3yThreadRowsFeedEntry = {
    type: "no3y-thread-rows",
    id,
    createdAt,
    runId,
    rows,
  };
  if (standingCache.size > 500) standingCache.clear();
  standingCache.set(id, next);
  return next;
}

/** Hangs each thread's row once, under the latest settled reply about it; rows with no such
    reply stand where their turn is, and the live turn's launches wait for its reply. Report
    notices leave the work rows. `feed` is the unfolded feed the presentation came from. */
export function placeNo3yThreadRows<Row extends PresentedRow>(
  presented: ReadonlyArray<Row>,
  feed: ReadonlyArray<ThreadFeedEntry>,
  liveRunId: RunId | null,
): ReadonlyArray<WithThreadRows<Row> | No3yThreadRowsFeedEntry> {
  const { launches, reports, launched } = readFeed(feed);
  if (launches.length === 0 && reports.length === 0) return presented;

  const replyByRun = new Map<RunId, { readonly index: number; readonly settled: boolean }>();
  const firstIndexByRun = new Map<RunId, number>();
  const lastIndexByRun = new Map<RunId, number>();
  presented.forEach((row, index) => {
    const runId = rowRunId(row);
    if (runId == null) return;
    if (!firstIndexByRun.has(runId)) firstIndexByRun.set(runId, index);
    lastIndexByRun.set(runId, index);
    if (row.type !== "message") return;
    const { message } = row as unknown as Extract<ThreadFeedEntry, { type: "message" }>;
    if (message.role !== "assistant") return;
    // Delete first so iteration stays in ascending reply order across runs.
    replyByRun.delete(runId);
    replyByRun.set(runId, { index, settled: !message.streaming && runId !== liveRunId });
  });

  // A launched thread's finished report draws no row: its launch row reads it live and moves down
  // to the report's wake. A question or approval keeps its own row in its wake.
  const reportThreadsByRun = new Map<RunId, Set<ThreadId>>();
  const inlineThreadsByRun = new Map<RunId, Set<ThreadId>>();
  for (const read of reports) {
    if (read.launchedThreadId === null || read.runId === null) continue;
    const map = read.report.requestKind === null ? reportThreadsByRun : inlineThreadsByRun;
    const threads = map.get(read.runId) ?? new Set<ThreadId>();
    threads.add(read.launchedThreadId);
    map.set(read.runId, threads);
  }

  const latestAbout = new Map<ThreadId, number>();
  if (launched.size > 0) {
    for (const [runId, { index, settled }] of replyByRun) {
      if (!settled) continue;
      const row = presented[index] as unknown as Extract<ThreadFeedEntry, { type: "message" }>;
      const inline = inlineThreadsByRun.get(runId);
      for (const threadId of [
        ...(reportThreadsByRun.get(runId) ?? []),
        ...linkedThreadIds(row.message),
      ]) {
        if (launched.has(threadId) && !inline?.has(threadId)) latestAbout.set(threadId, index);
      }
    }
  }

  const underReply = new Map<number, No3yThreadRow[]>();
  const before = new Map<number, Array<ReadLaunch | ReadReport>>();
  const after = new Map<number, ReadLaunch[]>();
  const placedLaunches = new Set<ThreadId>();

  for (const read of launches) {
    const { threadId } = read.launch;
    if (placedLaunches.has(threadId)) continue;
    const own = read.runId === null ? undefined : replyByRun.get(read.runId);
    const later = latestAbout.get(threadId);
    const row: No3yThreadRow = {
      kind: "launch",
      id: read.id,
      threadId,
      environmentId: read.launch.environmentId,
      title: read.launch.title,
    };
    if (later !== undefined && (own === undefined || later >= own.index)) {
      addTo(underReply, later, row);
    } else if (own !== undefined) {
      if (!own.settled) continue;
      addTo(underReply, own.index, row);
    } else if (read.runId === liveRunId) {
      continue;
    } else {
      const last = read.runId === null ? undefined : lastIndexByRun.get(read.runId);
      if (last === undefined) addTo(before, indexAfter(presented, read.createdAt), read);
      else addTo(after, last, read);
    }
    placedLaunches.add(threadId);
  }

  const reportIds = new Set<string>();
  for (const read of reports) {
    reportIds.add(read.id);
    const finished = read.report.requestKind === null;
    if (finished && read.launchedThreadId !== null) continue;
    const own = read.runId === null ? undefined : replyByRun.get(read.runId);
    if (finished && own?.settled === true) {
      addTo(underReply, own.index, {
        kind: "report",
        id: read.id,
        report: read.report,
        label: read.label,
      });
      continue;
    }
    const first = read.runId === null ? undefined : firstIndexByRun.get(read.runId);
    addTo(before, first ?? indexAfter(presented, read.createdAt), read);
  }

  const toRow = (read: ReadLaunch | ReadReport): No3yThreadRow =>
    "launch" in read
      ? {
          kind: "launch",
          id: read.id,
          threadId: read.launch.threadId,
          environmentId: read.launch.environmentId,
          title: read.launch.title,
        }
      : { kind: "report", id: read.id, report: read.report, label: read.label };
  const standingEntry = (reads: ReadonlyArray<ReadLaunch | ReadReport>) =>
    standing(
      `no3y-thread-rows:${reads[0]!.id}`,
      reads[0]!.createdAt,
      reads[0]!.runId,
      reads.map(toRow),
    );

  const out: Array<WithThreadRows<Row> | No3yThreadRowsFeedEntry> = [];
  for (let index = 0; index <= presented.length; index += 1) {
    const ahead = before.get(index);
    if (ahead !== undefined) out.push(standingEntry(ahead));
    const row = presented[index];
    if (row === undefined) break;
    const shown = withoutReports(row, reportIds);
    if (shown !== null) {
      const rows = underReply.get(index);
      if (rows === undefined) {
        out.push(shown);
      } else {
        const seen = new Set<string>();
        out.push(
          withRows(
            shown,
            rows.filter((candidate) => {
              const key = rowKey(candidate);
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            }),
          ),
        );
      }
    }
    const behind = after.get(index);
    if (behind !== undefined) out.push(standingEntry(behind));
  }
  return out;
}
