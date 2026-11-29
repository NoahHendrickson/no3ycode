/**
 * A thread an agent started with `t3_thread_launch`, read from its tool call — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The wire keeps only the `threadId` of
 * the tool's result (compactDynamicToolOutput), so the title comes from the call's input.
 */
import { resolveThreadCurrentPullRequestLink } from "@t3tools/client-runtime/thread-pull-requests";
import type {
  EnvironmentId,
  OrchestrationV2PendingBackgroundTask,
  OrchestrationV2TurnItemStatus,
  PullRequestMergeMethod,
  RunId,
  ThreadId,
  ThreadPullRequestLink,
  ThreadPullRequestSnapshot,
} from "@t3tools/contracts";
import { isPullRequestWatchTask } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import { hasThreadLinks, replaceThreadLinks } from "@t3tools/shared/threadLinks";
import { resolveT3McpToolId } from "@t3tools/shared/t3McpToolPresentation";
import { compactDynamicToolOutput } from "@t3tools/shared/toolOutput";

import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import type { SidebarThreadStatus } from "~/components/Sidebar.logic";
import type { TimelineEntry } from "~/session-logic";

import { pullRequestChipStateOf } from "../composerPullRequestChip.logic";
import {
  type ForkWorkReport,
  forkWorkReportOfEntry,
  forkWorkReportOfWorkEntry,
  forkWorkReportThreadId,
} from "../forkWorkReports";
import { backgroundWork } from "../backgroundWorkActivity.logic";

export interface ForkThreadLaunch {
  /** The input's title; null when an oversized input was cut down on the wire. */
  readonly title: string | null;
  /** Null until the call returns, or when it failed. */
  readonly threadId: ThreadId | null;
  /** Another machine the thread was started on; null for this one. */
  readonly environmentId: EnvironmentId | null;
  readonly callStatus: "starting" | "started" | "failed";
}

const IN_FLIGHT = new Set<OrchestrationV2TurnItemStatus>(["idle", "pending", "running", "waiting"]);

function stringField(input: unknown, key: string): string | null {
  if (typeof input !== "object" || input === null) return null;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export function forkThreadLaunchFromToolItem(item: {
  readonly toolName: string | null | undefined;
  readonly input: unknown;
  readonly output?: unknown;
  readonly status: OrchestrationV2TurnItemStatus;
}): ForkThreadLaunch | undefined {
  if (resolveT3McpToolId(item.toolName) !== "t3_thread_launch") return undefined;
  const output = compactDynamicToolOutput(item.output);
  const threadId = output?.isError ? null : ((output?.threadId as ThreadId | undefined) ?? null);
  const callStatus = IN_FLIGHT.has(item.status)
    ? "starting"
    : item.status === "completed" && threadId !== null
      ? "started"
      : "failed";
  return {
    title: stringField(item.input, "title"),
    threadId: callStatus === "started" ? threadId : null,
    environmentId: stringField(item.input, "environmentId") as EnvironmentId | null,
    callStatus,
  };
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

function forkThreadLaunchesEqual(a: ForkThreadLaunch, b: ForkThreadLaunch | undefined): boolean {
  return (
    b !== undefined &&
    a.title === b.title &&
    a.threadId === b.threadId &&
    a.environmentId === b.environmentId &&
    a.callStatus === b.callStatus
  );
}

/** The card's "what it is doing" line: the first line of the thread's latest message, as plain
    text (markdown marks dropped), or null when it has nothing to say. */
export function threadLaunchActivityLine(text: string | null | undefined): string | null {
  if (text == null) return null;
  const line = text
    .split("\n")
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate !== "" && !candidate.startsWith("```"));
  if (line === undefined) return null;
  const plain = line
    .replace(/^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]+/g, "")
    .trim();
  return plain === "" ? null : plain;
}

/** Where a pull request stands, as the next thing it waits on. */
export type ThreadPullRequestStage =
  | "draft"
  | "checks-failing"
  | "checks-running"
  | "ready"
  | "merged"
  | "closed";

export const THREAD_PULL_REQUEST_STAGE_LABELS: Record<ThreadPullRequestStage, string> = {
  draft: "Draft",
  "checks-failing": "Checks failing",
  "checks-running": "Checks running",
  ready: "Ready to merge",
  merged: "Merged",
  closed: "Closed",
};

/** The PR chip's state (open, draft, merged, closed), with an open PR's checks read as the next
    step reads them; null while open with nothing to report or nothing synced yet. */
export function threadPullRequestStage(
  snapshot: ThreadPullRequestSnapshot | null | undefined,
): ThreadPullRequestStage | null {
  if (snapshot == null) return null;
  const state = pullRequestChipStateOf(snapshot);
  if (state !== "open") return state ?? null;
  if (snapshot.checksState === "failing") return "checks-failing";
  if (snapshot.checksState === "pending") return "checks-running";
  return snapshot.checksState === "passing" &&
    snapshot.mergeability === "mergeable" &&
    snapshot.reviewDecision !== "changes-requested"
    ? "ready"
    : null;
}

/** A row's live read of its thread: its background work, `ready`, its current PR once that
    reads "Ready to merge" and nothing that can change it runs (the one place that decides it; a PR
    watch or a dev server left up never holds it back), and `open`, its current PR while open,
    ready or not. An archived thread takes no message, so it says so and offers no merge. */
export function threadRowLiveState(
  thread: {
    readonly pullRequests: ReadonlyArray<ThreadPullRequestLink>;
    readonly pendingBackgroundTasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>;
    readonly runtime: { readonly status: string } | null;
    readonly archivedAt?: string | null;
  } | null,
  status: SidebarThreadStatus | null,
): {
  readonly activity: string | null;
  readonly ready: ThreadPullRequestLink | null;
  readonly open: ThreadPullRequestLink | null;
} {
  if (thread === null) return { activity: null, ready: null, open: null };
  if (thread.archivedAt != null) return { activity: "Archived", ready: null, open: null };
  const { activity, busy } = backgroundWork(
    thread.pendingBackgroundTasks.filter((task) => !isPullRequestWatchTask(task)),
  );
  // "waiting" is also a turn blocked on a thread wait; only a parked runtime waits on its PR.
  const parked = status === "waiting" && thread.runtime?.status === "idle";
  const idle = (status === "ready" || parked) && !busy;
  const current = resolveThreadCurrentPullRequestLink(thread.pullRequests);
  return {
    activity,
    ready:
      idle && current !== null && threadPullRequestStage(current.snapshot) === "ready"
        ? current
        : null,
    open:
      current !== null && pullRequestChipStateOf(current.snapshot ?? null) === "open"
        ? current
        : null,
  };
}

/** The PR a launch row's ready-to-merge card holds: the current PR once it read ready, and from
    then on for as long as it stays open, so the card never shows and then goes. `seen` keeps the
    PRs that have read ready across remounts. */
export function readyCardLink(
  live: {
    readonly ready: ThreadPullRequestLink | null;
    readonly open: ThreadPullRequestLink | null;
  },
  seen: Set<string>,
): ThreadPullRequestLink | null {
  if (live.ready !== null) {
    seen.add(live.ready.url);
    return live.ready;
  }
  return live.open !== null && seen.has(live.open.url) ? live.open : null;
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

type MessageText = { readonly text: string };
const linkedThreadIdsByMessage = new WeakMap<MessageText, ReadonlySet<ThreadId>>();

/** The thread ids a reply's chips name, parsed once per message object. Uses `replaceThreadLinks`
    as a visitor to read `ThreadLink`s without an environment, collecting both written and
    percent-decoded ids as `threadLinkCandidates` does (matched by thread id across environments). */
function linkedThreadIds(message: MessageText): ReadonlySet<ThreadId> {
  let ids = linkedThreadIdsByMessage.get(message);
  if (ids === undefined) {
    const found = new Set<ThreadId>();
    if (hasThreadLinks(message.text)) {
      replaceThreadLinks(message.text, (link) => {
        found.add(link.threadId);
        try {
          const decoded = decodeURIComponent(link.threadId);
          if (decoded !== link.threadId && decoded !== "") found.add(decoded as ThreadId);
        } catch {
          // Malformed escapes keep only the written id.
        }
        return undefined;
      });
    }
    ids = found;
    linkedThreadIdsByMessage.set(message, ids);
  }
  return ids;
}

export interface ForkLaunchedThreads {
  /** Reports that draw no row, since their thread's launch row already shows it. */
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
    so a later report of that thread draws no row; a question or approval keeps its card where the
    conversation answers inline. The entries stay: a report notice starts its wake's turn. */
export function forkLaunchedThreads(
  entries: ReadonlyArray<TimelineEntry>,
  keepRequestReports: boolean,
): ForkLaunchedThreads {
  const hiddenReportIds = new Set<string>();
  const reportThreadsByRun = new Map<RunId, Set<ThreadId>>();
  const inlineThreadsByRun = new Map<RunId, Set<ThreadId>>();
  for (const { entry, report, launchedThreadId } of threadReports(entries)) {
    if (launchedThreadId === null) continue;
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

/** What the ready-to-merge card's Merge PR sends the thread that owns the PR: the owner's approval,
    with the thread's own last check before it merges, by the method the PR list would use. */
export function threadMergeRequestText(
  link: { readonly number: number; readonly url: string },
  method: PullRequestMergeMethod,
): string {
  return (
    `Merge PR #${link.number} (${link.url}). The owner approved it. Do one last check first: ` +
    "checks green, review comments answered, mergeable and up to date with its base. If all is " +
    `good, merge it (merge method: ${method}); if not, fix what you can or report back instead ` +
    "of merging."
  );
}
