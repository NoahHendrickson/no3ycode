/**
 * Where a host's thread rows sit in its phone transcript — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. Web's placeThreadRowsUnderReplies runs
 * on web timeline rows, so this ports it onto the mobile feed (no3yQuietTranscript has already
 * left out the quiet wakes).
 */
import {
  forkThreadLaunchFromToolItem,
  linkedThreadIds,
} from "@t3tools/client-runtime/fork-thread-launches";
import {
  forkWorkReportOf,
  forkWorkReportThreadId,
} from "@t3tools/client-runtime/fork-work-reports";
import {
  type ForkMergeWindow,
  forkMergeWindows,
} from "@t3tools/client-runtime/fork-timeline-cards";
import { notificationChildThreadId } from "@t3tools/client-runtime/state/thread-execution";
import type { EnvironmentId, RunId, ThreadId } from "@t3tools/contracts";

import type {
  PendingFoldFeedEntry,
  PendingThreadFeedEntry,
} from "../src/features/threads/pending-thread-feed";
import {
  type ThreadFeedActivity,
  type ThreadFeedEntry,
  type ThreadFeedLatestRun,
  threadFeedRunIsUnsettled,
} from "@t3tools/client-runtime/work-log/thread-feed";

/** A thread's hooked row: the thread to show, or a report's words when its thread is unknown. */
export type No3yThreadRow =
  | {
      readonly kind: "launch" | "report";
      readonly id: string;
      readonly key: string;
      readonly thread: { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };
      readonly fallbackTitle: string | null;
      /** Carries the next steps its thread offers (fork-next-steps); never a question's row. */
      readonly offers: boolean;
      /** The reply's text links the thread, so the link stands for it there. */
      readonly linked?: true;
      /** Which merge of the thread's this reply's strip holds (client-runtime forkMergeWindows). */
      readonly mergeWindow?: ForkMergeWindow;
      readonly mergeOnly?: boolean;
    }
  | {
      readonly kind: "report";
      readonly id: string;
      readonly key: string;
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

type PresentedRow = PendingThreadFeedEntry | PendingFoldFeedEntry;

interface Read {
  readonly runId: RunId | null;
  readonly createdAt: string;
  readonly row: No3yThreadRow;
}

/** A reply a thread's row can sit under, by its row index. */
interface Reply {
  readonly index: number;
  readonly createdAt: string;
}

interface ReadReport extends Read {
  readonly request: boolean;
  /** The thread a launch here started, which its launch row already shows. */
  readonly launchedThreadId: ThreadId | null;
}

function startedLaunch(activity: ThreadFeedActivity) {
  const item = activity.projectedItem.item;
  const launch = item.type === "dynamic_tool" ? forkThreadLaunchFromToolItem(item) : undefined;
  return launch?.threadId == null ? null : { ...launch, threadId: launch.threadId };
}

function workReport(activity: ThreadFeedActivity) {
  const item = activity.projectedItem.item;
  return item.type === "notification" && notificationChildThreadId(item.source) === undefined
    ? forkWorkReportOf({ id: item.id, summary: item.summary, source: item.source })
    : null;
}

type WorkGroup = Extract<ThreadFeedEntry, { readonly type: "activity-group" }>;

const workGroups = new WeakMap<WorkGroup, WorkGroup | null>();

/**
 * A host's work group without its started launches and its reports, which draw as their threads'
 * rows and so are no step of the turn's work. One holding the turn's unloaded work stays: it is
 * the only way to load the rest.
 */
export function no3yWorkGroup(group: WorkGroup): WorkGroup | null {
  const cached = workGroups.get(group);
  if (cached !== undefined) return cached;
  const activities = group.activities.filter(
    (activity) =>
      activity.projectedItem.item.deferredWork !== undefined ||
      (startedLaunch(activity) === null && workReport(activity) === null),
  );
  const shown =
    activities.length === 0
      ? null
      : activities.length === group.activities.length
        ? group
        : { ...group, activities };
  workGroups.set(group, shown);
  return shown;
}

/** The started launches and the reports in the feed, in feed order. */
function readFeed(feed: ReadonlyArray<ThreadFeedEntry>, environmentId: EnvironmentId) {
  const launches: Array<Read & { readonly threadId: ThreadId }> = [];
  const reports: ReadReport[] = [];
  const launched = new Set<ThreadId>();
  for (const entry of feed) {
    if (entry.type !== "activity-group") continue;
    for (const activity of entry.activities) {
      const item = activity.projectedItem.item;
      const report = workReport(activity);
      const launch = startedLaunch(activity);
      if (launch !== null) {
        const { threadId } = launch;
        launched.add(threadId);
        launches.push({
          runId: item.runId,
          createdAt: activity.createdAt,
          threadId,
          row: {
            kind: "launch",
            id: item.id,
            key: threadId,
            thread: { environmentId: launch.environmentId ?? environmentId, threadId },
            fallbackTitle: launch.title,
            offers: true,
          },
        });
      }
      if (report === null || item.type !== "notification") continue;
      // An older server names the thread only in the key.
      const threadId = report.threadId ?? forkWorkReportThreadId(report.key, launched);
      reports.push({
        runId: item.runId,
        createdAt: activity.createdAt,
        request: report.requestKind !== null,
        launchedThreadId: threadId !== null && launched.has(threadId) ? threadId : null,
        row:
          threadId === null
            ? { kind: "report", id: item.id, key: report.key, label: item.summary }
            : {
                kind: "report",
                id: item.id,
                key: threadId,
                thread: { environmentId, threadId },
                fallbackTitle: item.summary,
                offers: report.requestKind === null,
              },
      });
    }
  }
  return { launches, reports, launched };
}

function rowRunId(row: PresentedRow): RunId | null {
  switch (row.type) {
    case "message":
      return row.message.runId;
    case "pending-fold":
      return null;
    default:
      return row.runId;
  }
}

/** The reply a quiet wake's kept report joins: the latest one before the report's run, when only
    that reply's own rows and other quiet wakes lie between; -1 when another turn does. */
function replyBeforeQuietReport(
  presented: ReadonlyArray<PresentedRow>,
  index: number,
  quietRunIds: ReadonlySet<RunId>,
): number {
  let between: RunId | undefined;
  for (let at = index - 1; at >= 0; at -= 1) {
    const row = presented[at]!;
    const runId = rowRunId(row);
    if (row.type === "message") {
      const own = runId !== null && (between === undefined || between === runId);
      return row.message.role === "assistant" && own ? at : -1;
    }
    if (runId === null) return -1;
    if (quietRunIds.has(runId)) continue;
    if (between !== undefined && between !== runId) return -1;
    between = runId;
  }
  return -1;
}

/** Where a row with no turn of its own in view goes: before the first row after it in time. */
function indexAfter(presented: ReadonlyArray<PresentedRow>, createdAt: string): number {
  const index = presented.findIndex((row) => row.createdAt > createdAt);
  return index === -1 ? presented.length : index;
}

function addTo<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

function rowsEqual(a: ReadonlyArray<No3yThreadRow>, b: ReadonlyArray<No3yThreadRow>): boolean {
  return (
    a.length === b.length &&
    a.every((row, index) => {
      const other = b[index]!;
      if (row.id !== other.id || row.key !== other.key) return false;
      return "thread" in row
        ? "thread" in other &&
            row.thread.environmentId === other.thread.environmentId &&
            row.thread.threadId === other.thread.threadId &&
            row.fallbackTitle === other.fallbackTitle &&
            row.linked === other.linked &&
            row.mergeOnly === other.mergeOnly &&
            row.mergeWindow?.after === other.mergeWindow?.after &&
            row.mergeWindow?.until === other.mergeWindow?.until
        : "label" in other && row.label === other.label;
    })
  );
}

const NO_RUNS: ReadonlySet<RunId> = new Set();

/**
 * One feed's placer, held for the feed's life so unchanged rows keep their identity: each thread's
 * row hangs once, under the latest settled reply about it, else stands where its turn is. `feed`
 * is the host's unfolded feed, with the `quietRunIds` left out.
 */
export function createNo3yThreadRowPlacer() {
  const replyCopies = new WeakMap<
    object,
    { readonly rows: ReadonlyArray<No3yThreadRow>; readonly row: PresentedRow }
  >();
  let standingById = new Map<string, No3yThreadRowsFeedEntry>();

  return (
    presented: ReadonlyArray<PresentedRow>,
    feed: ReadonlyArray<ThreadFeedEntry>,
    latestRun: ThreadFeedLatestRun | null,
    environmentId: EnvironmentId,
    quietRunIds: ReadonlySet<RunId> = NO_RUNS,
  ): ReadonlyArray<PresentedRow | No3yThreadRowsFeedEntry> => {
    const { launches, reports, launched } = readFeed(feed, environmentId);
    if (launches.length === 0 && reports.length === 0) return presented;
    // A turn whose provider turn ended has replied, so its launches show while its run settles.
    const liveRunId =
      threadFeedRunIsUnsettled(latestRun) && latestRun.turnEnded !== true ? latestRun.runId : null;

    const replyByRun = new Map<RunId, { readonly index: number; readonly settled: boolean }>();
    const firstIndexByRun = new Map<RunId, number>();
    const lastIndexByRun = new Map<RunId, number>();
    presented.forEach((row, index) => {
      const runId = rowRunId(row);
      if (runId === null) return;
      if (!firstIndexByRun.has(runId)) firstIndexByRun.set(runId, index);
      lastIndexByRun.set(runId, index);
      if (row.type !== "message" || row.message.role !== "assistant") return;
      // Delete first so iteration stays in ascending reply order across runs.
      replyByRun.delete(runId);
      replyByRun.set(runId, { index, settled: !row.message.streaming && runId !== liveRunId });
    });

    // A launched thread's finished report draws no row: its launch row reads it live and moves
    // down to the report's wake. A question or approval keeps its own row in its wake.
    const reportThreadsByRun = new Map<RunId, ThreadId[]>();
    const inlineThreadsByRun = new Map<RunId, ThreadId[]>();
    for (const read of reports) {
      if (read.launchedThreadId === null || read.runId === null) continue;
      addTo(
        read.request ? inlineThreadsByRun : reportThreadsByRun,
        read.runId,
        read.launchedThreadId,
      );
    }

    // The settled replies about each launched thread, in order.
    const repliesAbout = new Map<ThreadId, Reply[]>();
    if (launched.size > 0) {
      for (const [runId, { index, settled }] of replyByRun) {
        const row = presented[index];
        if (!settled || row?.type !== "message") continue;
        const inline = inlineThreadsByRun.get(runId);
        for (const threadId of new Set([
          ...(reportThreadsByRun.get(runId) ?? []),
          ...linkedThreadIds(row.message),
        ])) {
          if (launched.has(threadId) && !inline?.includes(threadId)) {
            addTo(repliesAbout, threadId, { index, createdAt: row.createdAt });
          }
        }
      }
    }

    const underReply = new Map<number, No3yThreadRow[]>();
    const before = new Map<number, Read[]>();
    const after = new Map<number, Read[]>();
    const placedLaunches = new Set<ThreadId>();

    for (const read of launches) {
      if (placedLaunches.has(read.threadId)) continue;
      const own = read.runId === null ? undefined : replyByRun.get(read.runId);
      const at =
        own?.index ??
        (read.runId === null ? undefined : firstIndexByRun.get(read.runId)) ??
        indexAfter(presented, read.createdAt);
      // Its own turn's reply, then each later one about it: the last holds its row.
      const replies: Reply[] = [
        ...(own?.settled === true
          ? [{ index: own.index, createdAt: presented[own.index]!.createdAt }]
          : []),
        ...(repliesAbout.get(read.threadId) ?? []).filter(({ index }) =>
          own === undefined ? index >= at : index > own.index,
        ),
      ];
      if (replies.length > 0) {
        forkMergeWindows(replies).forEach((merge, index) => {
          addTo(underReply, replies[index]!.index, { ...read.row, ...merge });
        });
      } else if (own !== undefined) {
        continue;
      } else if (read.runId !== null && read.runId === liveRunId) {
        continue;
      } else {
        const last = read.runId === null ? undefined : lastIndexByRun.get(read.runId);
        if (last === undefined) addTo(before, at, read);
        else addTo(after, last, read);
      }
      placedLaunches.add(read.threadId);
    }

    // A thread not launched here shows only its latest finished report, as on the Mac.
    const latestFinished = new Map(
      reports.filter((read) => !read.request).map((read) => [read.row.key, read]),
    );
    for (const read of reports) {
      if (
        !read.request &&
        (read.launchedThreadId !== null || latestFinished.get(read.row.key) !== read)
      ) {
        continue;
      }
      const own = read.runId === null ? undefined : replyByRun.get(read.runId);
      if (!read.request && own?.settled === true) {
        addTo(underReply, own.index, read.row);
        continue;
      }
      const first = read.runId === null ? undefined : firstIndexByRun.get(read.runId);
      // A quiet wake left only its report, which joins the reply before it, as on the Mac.
      if (
        !read.request &&
        own === undefined &&
        read.runId !== null &&
        quietRunIds.has(read.runId)
      ) {
        const reply = replyBeforeQuietReport(
          presented,
          first ?? indexAfter(presented, read.createdAt),
          quietRunIds,
        );
        if (reply >= 0) {
          addTo(underReply, reply, read.row);
          continue;
        }
      }
      addTo(before, first ?? indexAfter(presented, read.createdAt), read);
    }

    const nextStanding = new Map<string, No3yThreadRowsFeedEntry>();
    const standing = (reads: ReadonlyArray<Read>): No3yThreadRowsFeedEntry => {
      const first = reads[0]!;
      const id = `no3y-thread-rows:${first.row.id}`;
      const rows = reads.map((read) => read.row);
      const previous = standingById.get(id);
      const entry =
        previous !== undefined &&
        previous.createdAt === first.createdAt &&
        previous.runId === first.runId &&
        rowsEqual(previous.rows, rows)
          ? previous
          : {
              type: "no3y-thread-rows" as const,
              id,
              createdAt: first.createdAt,
              runId: first.runId,
              rows,
            };
      nextStanding.set(id, entry);
      return entry;
    };

    /** The row as shown: a reply carries its threads' rows, each thread once. */
    const shown = (row: PresentedRow, index: number): PresentedRow => {
      const threadRows = underReply.get(index);
      if (threadRows === undefined) return row;
      const links = row.type === "message" ? linkedThreadIds(row.message) : undefined;
      const seen = new Set<string>();
      const rows = threadRows.flatMap((candidate): No3yThreadRow[] => {
        if (seen.has(candidate.key)) return [];
        seen.add(candidate.key);
        return "thread" in candidate && links?.has(candidate.thread.threadId) === true
          ? [{ ...candidate, linked: true }]
          : [candidate];
      });
      const copy = replyCopies.get(row);
      if (copy !== undefined && rowsEqual(copy.rows, rows)) return copy.row;
      const next = { ...row, no3yThreadRows: rows };
      replyCopies.set(row, { rows, row: next });
      return next;
    };

    const out: Array<PresentedRow | No3yThreadRowsFeedEntry> = [];
    for (let index = 0; index <= presented.length; index += 1) {
      const ahead = before.get(index);
      if (ahead !== undefined) out.push(standing(ahead));
      const row = presented[index];
      if (row === undefined) break;
      out.push(shown(row, index));
      const behind = after.get(index);
      if (behind !== undefined) out.push(standing(behind));
    }
    standingById = nextStanding;
    return out;
  };
}
