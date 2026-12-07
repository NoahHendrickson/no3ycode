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
  forkDelegatedQuestionOf,
  forkWorkReportOf,
  forkWorkReportRequestId,
  forkWorkReportThreadId,
} from "@t3tools/client-runtime/fork-work-reports";
import {
  type ForkMergeWindow,
  forkMergeWindows,
  forkRepliesAbout,
  type ForkReplyPlace,
} from "@t3tools/client-runtime/fork-timeline-cards";
import { notificationChildThreadId } from "@t3tools/client-runtime/state/thread-execution";
import type { EnvironmentId, RunId, RuntimeRequestId, ThreadId } from "@t3tools/contracts";
import * as Equal from "effect/Equal";

import type {
  PendingFoldFeedEntry,
  PendingThreadFeedEntry,
} from "../src/features/threads/pending-thread-feed";
import { NO3Y_LIVE_ROW_ID, NO3Y_LIVE_TOOL_PREFIX } from "./no3yLiveStatus";
import {
  type ThreadFeedActivity,
  type ThreadFeedEntry,
  type ThreadFeedLatestRun,
  threadFeedRunIsUnsettled,
} from "@t3tools/client-runtime/work-log/thread-feed";
import type { No3yHostKind } from "./no3yHostSheet";

/** A thread's hooked row: the thread to show, or a report's words when its thread is unknown. */
export type No3yThreadRow =
  | {
      readonly kind: "launch" | "report";
      readonly id: string;
      readonly key: string;
      readonly thread: { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };
      readonly fallbackTitle: string | null;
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

/** A thread's question or approval, answered in the host's feed. */
export interface No3yThreadRequest {
  /** The report's `threadId:requestId`. */
  readonly reportKey: string;
  readonly requestId: RuntimeRequestId | null;
  readonly kind: "question" | "approval";
  readonly thread: { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };
  readonly fallbackTitle: string;
  /** A launch row here already draws the thread. */
  readonly launchedHere: boolean;
}

interface HostFeedEntry {
  readonly id: string;
  readonly createdAt: string;
  readonly runId: RunId | null;
}

/** What a host's feed holds besides its own rows: thread rows with no settled reply to hang from,
    standing where their turn is, and each question or approval on its own. */
export type No3yHostFeedEntry =
  | (HostFeedEntry & {
      readonly type: "no3y-thread-rows";
      readonly rows: ReadonlyArray<No3yThreadRow>;
    })
  | (HostFeedEntry & {
      readonly type: "no3y-thread-request";
      readonly request: No3yThreadRequest;
    });

type PresentedRow = PendingThreadFeedEntry | PendingFoldFeedEntry;

interface Read {
  readonly runId: RunId | null;
  readonly createdAt: string;
  readonly row: No3yThreadRow;
}

interface ReadReport extends Read {
  /** Set for a question or approval whose thread is known. */
  readonly request: No3yThreadRequest | null;
  /** A question or approval, its thread known or not. */
  readonly asks: boolean;
  /** The thread a launch here started, which its launch row already shows. */
  readonly launchedThreadId: ThreadId | null;
}

function startedLaunch(activity: ThreadFeedActivity) {
  const item = activity.projectedItem.item;
  const launch = item.type === "dynamic_tool" ? forkThreadLaunchFromToolItem(item) : undefined;
  return launch?.threadId == null ? null : { ...launch, threadId: launch.threadId };
}

function workReport(activity: ThreadFeedActivity, host: No3yHostKind) {
  const item = activity.projectedItem.item;
  if (item.type !== "notification") return null;
  // A coordinator's delegated child reports its question through its own notice.
  const delegated = host === "coordinator" ? forkDelegatedQuestionOf(item) : null;
  if (delegated !== null) return delegated;
  return notificationChildThreadId(item.source) === undefined
    ? forkWorkReportOf({ id: item.id, summary: item.summary, source: item.source })
    : null;
}

type WorkGroup = Extract<ThreadFeedEntry, { readonly type: "activity-group" }>;

const workGroupsByHost = {
  sprint: new WeakMap<WorkGroup, WorkGroup | null>(),
  coordinator: new WeakMap<WorkGroup, WorkGroup | null>(),
};

/**
 * A host's work group without its started launches and its reports, which draw as their threads'
 * rows and so are no step of the turn's work. One holding the turn's unloaded work stays: it is
 * the only way to load the rest.
 */
function no3yWorkGroup(group: WorkGroup, host: No3yHostKind): WorkGroup | null {
  const workGroups = workGroupsByHost[host];
  const cached = workGroups.get(group);
  if (cached !== undefined) return cached;
  const activities = group.activities.filter(
    (activity) =>
      activity.projectedItem.item.deferredWork !== undefined ||
      (startedLaunch(activity) === null && workReport(activity, host) === null),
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

/** no3yWorkGroup for each host, as the feed display's `workGroup`. */
export const NO3Y_WORK_GROUP = {
  sprint: (group: WorkGroup) => no3yWorkGroup(group, "sprint"),
  coordinator: (group: WorkGroup) => no3yWorkGroup(group, "coordinator"),
} as const;

/** The started launches and the reports in the feed, in feed order. */
function readFeed(
  feed: ReadonlyArray<ThreadFeedEntry>,
  environmentId: EnvironmentId,
  host: No3yHostKind,
) {
  const launches: Array<Read & { readonly threadId: ThreadId }> = [];
  const reports: ReadReport[] = [];
  const launched = new Set<ThreadId>();
  for (const entry of feed) {
    if (entry.type !== "activity-group") continue;
    for (const activity of entry.activities) {
      const item = activity.projectedItem.item;
      const report = workReport(activity, host);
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
          },
        });
      }
      if (report === null || item.type !== "notification") continue;
      // An older server names the thread only in the key.
      const threadId = report.threadId ?? forkWorkReportThreadId(report.key, launched);
      reports.push({
        runId: item.runId,
        createdAt: activity.createdAt,
        asks: report.requestKind !== null,
        request:
          report.requestKind === null || threadId === null
            ? null
            : {
                reportKey: report.key,
                requestId: forkWorkReportRequestId(report.key, threadId),
                kind: report.requestKind,
                thread: { environmentId, threadId },
                fallbackTitle: item.summary,
                launchedHere: launched.has(threadId),
              },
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

/** The last of each run's rows that a question or approval of the run goes after: all it says and
    did, above its live line and the running tools over that. */
function lastSaidByRun(presented: ReadonlyArray<PresentedRow>): ReadonlyMap<RunId, number> {
  const live = presented.findIndex((row) => row.id === NO3Y_LIVE_ROW_ID);
  let end = live === -1 ? presented.length : live;
  const tool = presented[end - 1];
  if (tool?.id.startsWith(NO3Y_LIVE_TOOL_PREFIX) === true) {
    end -= 1;
    // An open group's steps sit over its row.
    if (tool.type === "work-toggle" && tool.expanded) {
      while (presented[end - 1]?.type === "activity-group") end -= 1;
    }
  }
  const last = new Map<RunId, number>();
  for (let index = 0; index < end; index += 1) {
    const runId = rowRunId(presented[index]!);
    if (runId !== null) last.set(runId, index);
  }
  return last;
}

/** Where a row with no turn of its own in view goes: before the first row after it in time. */
function indexAfter(presented: ReadonlyArray<PresentedRow>, createdAt: string): number {
  const index = presented.findIndex((row) => row.createdAt > createdAt);
  return index === -1 ? presented.length : index;
}

/** What stands at one place in the feed: rows as one list, then each ask. */
interface Slot {
  readonly rows: Read[];
  readonly asks: Array<Read & { readonly request: No3yThreadRequest }>;
}

function slotAt(slots: Map<number, Slot>, index: number): Slot {
  const slot = slots.get(index) ?? { rows: [], asks: [] };
  slots.set(index, slot);
  return slot;
}

function addTo<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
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
  let standingById = new Map<string, No3yHostFeedEntry>();
  let cachedInput: {
    readonly presented: ReadonlyArray<PresentedRow>;
    readonly feed: ReadonlyArray<ThreadFeedEntry>;
    readonly liveRunId: RunId | null;
    readonly environmentId: EnvironmentId;
    readonly host: No3yHostKind;
    readonly quietRunIds: ReadonlySet<RunId>;
    readonly result: ReadonlyArray<PresentedRow | No3yHostFeedEntry>;
  } | null = null;

  return (
    presented: ReadonlyArray<PresentedRow>,
    feed: ReadonlyArray<ThreadFeedEntry>,
    latestRun: ThreadFeedLatestRun | null,
    environmentId: EnvironmentId,
    host: No3yHostKind,
    quietRunIds: ReadonlySet<RunId> = NO_RUNS,
  ): ReadonlyArray<PresentedRow | No3yHostFeedEntry> => {
    // A turn whose provider turn ended has replied, so its launches show while its run settles.
    const liveRunId =
      threadFeedRunIsUnsettled(latestRun) && latestRun.turnEnded !== true ? latestRun.runId : null;
    if (
      cachedInput !== null &&
      cachedInput.presented === presented &&
      cachedInput.feed === feed &&
      cachedInput.liveRunId === liveRunId &&
      cachedInput.environmentId === environmentId &&
      cachedInput.host === host &&
      cachedInput.quietRunIds === quietRunIds
    ) {
      return cachedInput.result;
    }
    const { launches, reports, launched } = readFeed(feed, environmentId, host);
    if (launches.length === 0 && reports.length === 0) {
      cachedInput = {
        presented,
        feed,
        liveRunId,
        environmentId,
        host,
        quietRunIds,
        result: presented,
      };
      return presented;
    }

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
    const reportThreadsByRun = new Map<RunId, Set<ThreadId>>();
    const inlineThreadsByRun = new Map<RunId, Set<ThreadId>>();
    for (const read of reports) {
      if (read.launchedThreadId === null || read.runId === null) continue;
      const byRun = read.asks ? inlineThreadsByRun : reportThreadsByRun;
      byRun.set(read.runId, (byRun.get(read.runId) ?? new Set()).add(read.launchedThreadId));
    }

    // The settled replies about each launched thread, in order.
    const repliesAbout = forkRepliesAbout(
      [...replyByRun].flatMap(([runId, { index, settled }]) => {
        const row = presented[index];
        return settled && row?.type === "message"
          ? [{ runId, index, message: row.message, createdAt: row.createdAt }]
          : [];
      }),
      { launched, reportThreadsByRun, inlineThreadsByRun },
    );

    const underReply = new Map<number, No3yThreadRow[]>();
    const before = new Map<number, Slot>();
    const after = new Map<number, Slot>();
    const placedLaunches = new Set<ThreadId>();

    for (const read of launches) {
      if (placedLaunches.has(read.threadId)) continue;
      const own = read.runId === null ? undefined : replyByRun.get(read.runId);
      const at =
        own?.index ??
        (read.runId === null ? undefined : firstIndexByRun.get(read.runId)) ??
        indexAfter(presented, read.createdAt);
      // Its own turn's reply, then each later one about it: the last holds its row.
      const replies: ForkReplyPlace[] = [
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
        const slot = last === undefined ? slotAt(before, at) : slotAt(after, last);
        slot.rows.push(read);
      }
      placedLaunches.add(read.threadId);
    }

    // A thread not launched here shows only its latest finished report, as on the Mac.
    const latestFinished = new Map(
      reports.filter((read) => !read.asks).map((read) => [read.row.key, read]),
    );
    const lastSaid = reports.some((read) => read.request !== null)
      ? lastSaidByRun(presented)
      : undefined;
    for (const read of reports) {
      const { request } = read;
      if (request !== null) {
        // After all its wake says, so what it asks about reads first; with no reply it shows anyway.
        const last = read.runId === null ? undefined : lastSaid?.get(read.runId);
        const first = read.runId === null ? undefined : firstIndexByRun.get(read.runId);
        const slot =
          last === undefined
            ? slotAt(before, first ?? indexAfter(presented, read.createdAt))
            : slotAt(after, last);
        slot.asks.push({ ...read, request });
        continue;
      }
      if (
        !read.asks &&
        (read.launchedThreadId !== null || latestFinished.get(read.row.key) !== read)
      ) {
        continue;
      }
      const own = read.runId === null ? undefined : replyByRun.get(read.runId);
      if (!read.asks && own?.settled === true) {
        addTo(underReply, own.index, read.row);
        continue;
      }
      const first = read.runId === null ? undefined : firstIndexByRun.get(read.runId);
      // A quiet wake left only its report, which joins the reply before it, as on the Mac.
      if (!read.asks && own === undefined && read.runId !== null && quietRunIds.has(read.runId)) {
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
      slotAt(before, first ?? indexAfter(presented, read.createdAt)).rows.push(read);
    }

    const nextStanding = new Map<string, No3yHostFeedEntry>();
    const placeOf = ({ row, createdAt, runId }: Read): HostFeedEntry => ({
      id: `no3y-thread-rows:${row.id}`,
      createdAt,
      runId,
    });
    /** The entry as last placed, when nothing in it changed. */
    const kept = (entry: No3yHostFeedEntry): No3yHostFeedEntry => {
      const previous = standingById.get(entry.id);
      const same = previous !== undefined && Equal.equals(previous, entry) ? previous : entry;
      nextStanding.set(entry.id, same);
      return same;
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
      if (copy !== undefined && Equal.equals(copy.rows, rows)) return copy.row;
      const next = { ...row, no3yThreadRows: rows };
      replyCopies.set(row, { rows, row: next });
      return next;
    };

    const out: Array<PresentedRow | No3yHostFeedEntry> = [];
    const stand = (slot: Slot | undefined) => {
      if (slot === undefined) return;
      const [first] = slot.rows;
      if (first !== undefined) {
        const rows = slot.rows.map((read) => read.row);
        out.push(kept({ type: "no3y-thread-rows", ...placeOf(first), rows }));
      }
      // Each stands alone, so one being answered keeps its place in the list as others come and go.
      for (const ask of slot.asks) {
        out.push(kept({ type: "no3y-thread-request", ...placeOf(ask), request: ask.request }));
      }
    };
    for (let index = 0; index <= presented.length; index += 1) {
      stand(before.get(index));
      const row = presented[index];
      if (row === undefined) break;
      out.push(shown(row, index));
      stand(after.get(index));
    }
    standingById = nextStanding;
    cachedInput = { presented, feed, liveRunId, environmentId, host, quietRunIds, result: out };
    return out;
  };
}
