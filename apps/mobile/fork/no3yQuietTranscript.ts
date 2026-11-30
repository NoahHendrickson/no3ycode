/**
 * What a sprint's or coordinator's phone transcript leaves out — see
 * `.fork/customizations.yaml#fork-quiet-transcript`: its wakes that found nothing and its
 * automatic compactions, by the rules the Mac uses (client-runtime forkQuietTranscript). This
 * reads the mobile feed into those rules and drops what they hide, before the feed folds.
 */
import {
  type ForkCompactionRead,
  type ForkQuietWakeMode,
  type ForkQuietWakeRead,
  forkLastThreadReports,
  forkQuietCompactions,
  forkQuietWakeRunIds,
  forkWithoutQuietRuns,
} from "@t3tools/client-runtime/fork-quiet-transcript";
import { forkThreadLaunchFromToolItem } from "@t3tools/client-runtime/fork-thread-launches";
import {
  forkDelegatedQuestionOf,
  forkWorkReportOf,
} from "@t3tools/client-runtime/fork-work-reports";
import { notificationChildThreadId } from "@t3tools/client-runtime/state/thread-execution";
import { idleCompactionOf, isCompactionCommandMessage, type RunId } from "@t3tools/contracts";
import { claudeResumeCompactionAge } from "@t3tools/shared/claudeCompaction";

import {
  failedFeedRunIds,
  type ThreadFeedActivity,
  type ThreadFeedEntry,
  type ThreadFeedLatestRun,
  threadFeedRunIsUnsettled,
} from "../src/lib/threadActivity";
import type { No3yHostKind } from "./no3yHostSheet";

/** One feed entry, or one activity of a work group: a group can hold several launches. */
interface Unit {
  readonly entry: ThreadFeedEntry;
  readonly activity: ThreadFeedActivity | null;
}

type ActivityItem = ThreadFeedActivity["projectedItem"]["item"];

function readActivity(item: ActivityItem): ForkQuietWakeRead {
  const { runId } = item;
  if (item.type === "user_input_request" || item.type === "approval_request") {
    return { kind: "asks-owner", runId };
  }
  if (item.type === "dynamic_tool") {
    const launch = forkThreadLaunchFromToolItem(item);
    return launch?.callStatus === "started"
      ? { kind: "started-launch", runId, threadId: launch.threadId }
      : { kind: "other", runId };
  }
  if (item.type !== "notification") return { kind: "other", runId };
  if (forkDelegatedQuestionOf(item) !== null) return { kind: "delegated-question", runId };
  if (item.source.kind === "delegated_task") {
    return item.outcome === "completed"
      ? { kind: "delegated-completion", runId }
      : { kind: "other", runId };
  }
  if (notificationChildThreadId(item.source) !== undefined) return { kind: "other", runId };
  const report = forkWorkReportOf({ id: item.id, summary: item.summary, source: item.source });
  return report === null ? { kind: "other", runId } : { kind: "work-report", runId, report };
}

const wakeReads = new WeakMap<object, ForkQuietWakeRead>();

function readWake({ entry, activity }: Unit): ForkQuietWakeRead {
  const key = activity ?? entry;
  const cached = wakeReads.get(key);
  if (cached !== undefined) return cached;
  let fact: ForkQuietWakeRead;
  if (activity !== null) {
    fact = readActivity(activity.projectedItem.item);
  } else if (entry.type === "message") {
    const { message } = entry;
    fact =
      message.role === "assistant"
        ? { kind: "reply", runId: message.runId, messageId: message.id, text: message.text }
        : {
            kind: "prompt",
            runId: message.runId,
            messageId: message.id,
            owner:
              (message.createdBy ?? "user") === "user" && message.scheduledTaskId === undefined,
          };
  } else {
    fact = { kind: "other", runId: entry.runId };
  }
  wakeReads.set(key, fact);
  return fact;
}

function readCompaction({ entry, activity }: Unit): ForkCompactionRead {
  if (activity === null) {
    if (entry.type !== "message" || entry.message.runId === null) return null;
    const { message } = entry;
    return isCompactionCommandMessage(message)
      ? {
          kind: "compact-command",
          runId: message.runId,
          idle: idleCompactionOf(message) !== undefined,
        }
      : null;
  }
  const item = activity.projectedItem.item;
  if (item.runId === null) return null;
  const answer = activity.workEntry.questionAnswer;
  if (answer !== undefined && claudeResumeCompactionAge(answer) !== null) {
    return { kind: "resume-answer", runId: item.runId };
  }
  return item.type === "compaction"
    ? { kind: "compaction", runId: item.runId, failed: item.status === "failed" }
    : null;
}

function unitsOf(feed: ReadonlyArray<ThreadFeedEntry>): Unit[] {
  const units: Unit[] = [];
  for (const entry of feed) {
    if (entry.type === "activity-group") {
      for (const activity of entry.activities) units.push({ entry, activity });
    } else {
      units.push({ entry, activity: null });
    }
  }
  return units;
}

/** Runs that did not end well: a failure, or the owner stopping them. */
function unfinishedRunIds(
  feed: ReadonlyArray<ThreadFeedEntry>,
  latestRun: ThreadFeedLatestRun | null,
): ReadonlySet<RunId> {
  const runIds = new Set(failedFeedRunIds(feed, latestRun));
  for (const entry of feed) {
    if (entry.type !== "activity-group") continue;
    for (const activity of entry.activities) {
      const item = activity.projectedItem.item;
      if (item.type === "run_interrupt_result" && item.runId !== null) runIds.add(item.runId);
    }
  }
  return runIds;
}

const NO_RUNS: ReadonlySet<RunId> = new Set();
const quietRunIdsByFeed = new WeakMap<ReadonlyArray<ThreadFeedEntry>, ReadonlySet<RunId>>();

/** The quiet wake runs left out of a feed this module returned (none for any other feed). */
export function no3yQuietRunIds(feed: ReadonlyArray<ThreadFeedEntry>): ReadonlySet<RunId> {
  return quietRunIdsByFeed.get(feed) ?? NO_RUNS;
}

/** A host's feed without its quiet wakes and quiet compactions; the same array when nothing
    hides. Messages carry no attempt here, so only the unsettled run counts as unfinished, and a
    failed or stopped run always shows. `revealedMessageId` (a jump's target) keeps its run. */
export function no3yQuietFeed(
  feed: ReadonlyArray<ThreadFeedEntry>,
  host: No3yHostKind,
  latestRun: ThreadFeedLatestRun | null,
  revealedMessageId: string | null,
): ReadonlyArray<ThreadFeedEntry> {
  const mode: ForkQuietWakeMode = host === "sprint" ? "bot" : "coordinator";
  const units = unitsOf(feed);
  const runIds = forkQuietWakeRunIds(units, readWake, mode, {
    unsettledRunId: threadFeedRunIsUnsettled(latestRun) ? latestRun.runId : null,
    failedRunIds: unfinishedRunIds(feed, latestRun),
    revealedMessageId,
  });
  const kept = new Set(
    forkWithoutQuietRuns(units, readWake, runIds, mode, {
      keepRequestReports: true,
      keep: forkLastThreadReports(units, readWake),
    }),
  );
  const compactions = forkQuietCompactions(units, readCompaction).entries;
  const shows = (unit: Unit) => kept.has(unit) && !compactions.has(unit);
  if (units.every(shows)) return feed;

  const out: ThreadFeedEntry[] = [];
  let index = 0;
  for (const entry of feed) {
    if (entry.type !== "activity-group") {
      if (shows(units[index]!)) out.push(entry);
      index += 1;
      continue;
    }
    const activities = entry.activities.filter((_, offset) => shows(units[index + offset]!));
    index += entry.activities.length;
    if (activities.length === entry.activities.length) out.push(entry);
    else if (activities.length > 0) out.push({ ...entry, activities });
  }
  quietRunIdsByFeed.set(out, runIds);
  return out;
}

/**
 * One feed's quieting, held for the screen's life (`useState(createNo3yQuietFeed)`), so an
 * unchanged feed keeps its identity and the feed below does no work. Null `host`: the feed as is.
 */
export function createNo3yQuietFeed() {
  let last: {
    readonly feed: ReadonlyArray<ThreadFeedEntry>;
    readonly host: No3yHostKind;
    readonly latestRun: ThreadFeedLatestRun | null;
    readonly revealedMessageId: string | null;
    readonly out: ReadonlyArray<ThreadFeedEntry>;
  } | null = null;
  return (
    feed: ReadonlyArray<ThreadFeedEntry>,
    host: No3yHostKind | null,
    latestRun: ThreadFeedLatestRun | null,
    revealedMessageId: string | null,
  ): ReadonlyArray<ThreadFeedEntry> => {
    if (host === null) return feed;
    if (
      last !== null &&
      last.feed === feed &&
      last.host === host &&
      last.latestRun === latestRun &&
      last.revealedMessageId === revealedMessageId
    ) {
      return last.out;
    }
    const out = no3yQuietFeed(feed, host, latestRun, revealedMessageId);
    last = { feed, host, latestRun, revealedMessageId, out };
    return out;
  };
}
