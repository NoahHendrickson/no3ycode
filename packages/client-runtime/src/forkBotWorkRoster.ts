/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * Whose work a thread is — see `.fork/customizations.yaml#fork-bot-work-threads`. A thread a bot
 * launched carries `bot-work:<bot id>` (the server's orchestration-v2/forkBotWork). Shared by the
 * Mac (custom/bots/botWorkRoster) and iOS.
 */
import {
  isListedThreadLineage,
  type OrchestrationV2ThreadShell,
  ThreadId,
} from "@t3tools/contracts";
import { forkBotWorkOwner, forkRemoteOwnerRef } from "@t3tools/shared/forkBotTags";

import { threadRowLiveState, threadRowTurnOf } from "./forkThreadRowLiveState.ts";
import type { EnvironmentThreadShell } from "./state/models.ts";

/** The id of the bot a thread works for, or null for every other thread. */
export function botWorkOwnerId(shell: Pick<OrchestrationV2ThreadShell, "tags">): ThreadId | null {
  const owner = forkBotWorkOwner(shell.tags);
  return owner === null ? null : ThreadId.make(owner);
}

export function botWorkOwnerRef<E extends string>(thread: {
  readonly environmentId: E;
  readonly source: Pick<OrchestrationV2ThreadShell, "tags">;
}) {
  const owner = botWorkOwnerId(thread.source);
  return owner === null
    ? null
    : (forkRemoteOwnerRef(owner) ?? { environmentId: thread.environmentId, threadId: owner });
}

/** The thread a thread belongs under: a subagent's parent, else the bot a bot's work names. The
    one answer for the header's back link and for whose Threads panel a thread shows. */
export function threadParentOf(
  thread: Pick<EnvironmentThreadShell, "lineage" | "environmentId"> & {
    readonly source: Pick<EnvironmentThreadShell["source"], "tags">;
  },
) {
  const { lineage } = thread;
  if (lineage.relationshipToParent === "subagent" && lineage.parentThreadId !== null) {
    return {
      environmentId: thread.environmentId,
      threadId: lineage.parentThreadId,
      kind: "subagent",
    } as const;
  }
  if (!isListedThreadLineage(lineage)) return null;
  const bot = botWorkOwnerRef(thread);
  return bot === null ? null : ({ ...bot, kind: "bot" } as const);
}

/** A status section, as each client folds its own status mark into one. */
export type HostChildBucket = "drafts" | "input" | "done" | "working" | "idle";

/** Where a host's child shows in its Threads panel or sheet. */
export type HostChildGroupKey = Exclude<HostChildBucket, "drafts"> | "ready" | "settled";

/** What needs the owner first, then what to merge, what to read, what runs, what rests, and what
    was put away. */
export const HOST_CHILD_GROUP_ORDER: ReadonlyArray<HostChildGroupKey> = [
  "input",
  "ready",
  "done",
  "working",
  "idle",
  "settled",
];

/** Each section's name, on the Mac panel and the iOS sheet alike. */
export const HOST_CHILD_GROUP_LABELS: Record<HostChildGroupKey, string> = {
  input: "Needs input",
  ready: "Ready to merge",
  done: "Completed",
  working: "Working",
  idle: "Idle",
  settled: "Settled",
};

/** Blocked on the owner now, which a settled thread can become again. */
function asksOwner(kind: string | null): boolean {
  return kind === "approval" || kind === "input" || kind === "request";
}

/** A child's section by its status: a settled thread is put away, a settled failure too, unless it
    works or asks again; a draft rests in Idle. `kind` is the client's status mark. */
export function hostChildGroupKey(
  thread: Pick<EnvironmentThreadShell, "settledOverride">,
  kind: string | null,
  bucket: HostChildBucket,
): HostChildGroupKey {
  if (thread.settledOverride === "settled" && bucket !== "working" && !asksOwner(kind)) {
    return "settled";
  }
  return bucket === "drafts" ? "idle" : bucket;
}

type HostChildThread = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "archivedAt"
  | "lineage"
  | "settledOverride"
  | "title"
  | "branch"
  | "projectId"
  | "createdAt"
  | "updatedAt"
  | "latestUserMessageAt"
  | "pullRequests"
  | "pendingBackgroundTasks"
  | "runtime"
> & { readonly source: Pick<EnvironmentThreadShell["source"], "tags"> };

/** One of a host's children: the panel's live work, unarchived, with a scoped parent. */
export function isHostChild(
  thread: HostChildThread,
  host: { readonly environmentId: string; readonly threadId: string },
): boolean {
  const parent = threadParentOf(thread);
  return (
    thread.archivedAt === null &&
    parent?.environmentId === host.environmentId &&
    parent.threadId === host.threadId
  );
}

/** How the rows inside each section are ordered. */
export type HostChildSort = "activity" | "newest" | "oldest" | "title";

export const HOST_CHILD_SORTS: ReadonlyArray<HostChildSort> = [
  "activity",
  "newest",
  "oldest",
  "title",
];

export const HOST_CHILD_SORT_LABELS: Record<HostChildSort, string> = {
  activity: "Last activity",
  newest: "Newest",
  oldest: "Oldest",
  title: "Title",
};

function activityAt(thread: HostChildThread): string {
  return thread.latestUserMessageAt ?? thread.updatedAt;
}

const COMPARE: Record<HostChildSort, (left: HostChildThread, right: HostChildThread) => number> = {
  activity: (left, right) => activityAt(right).localeCompare(activityAt(left)),
  newest: (left, right) => right.createdAt.localeCompare(left.createdAt),
  oldest: (left, right) => left.createdAt.localeCompare(right.createdAt),
  title: (left, right) => left.title.localeCompare(right.title, undefined, { sensitivity: "base" }),
};

export interface HostChildGroup<Row> {
  readonly key: HostChildGroupKey;
  readonly rows: ReadonlyArray<Row>;
}

/** A host's children in HOST_CHILD_GROUP_ORDER's sections, each ordered by `sort`, empty ones
    left out; `classify` reads a child's status the client's own way. A child whose own PR reads
    ready to merge now (threadRowLiveState) sits in Ready to merge, settled or not (owner,
    2026-12-02); only Needs input outranks it. A pure read: no memory, so no render order. */
export function groupHostChildren<T extends HostChildThread, Row extends { readonly thread: T }>(
  threads: ReadonlyArray<T>,
  host: { readonly environmentId: string; readonly threadId: string },
  options: {
    readonly classify: (thread: T) => {
      readonly row: Row;
      readonly kind: string | null;
      readonly bucket: HostChildBucket;
      /** The client's thread status (the sidebar's), which says whether its turn is over. */
      readonly status: string | null;
    };
    readonly sort: HostChildSort;
  },
): ReadonlyArray<HostChildGroup<Row>> {
  const byGroup = new Map<HostChildGroupKey, Row[]>();
  for (const thread of threads) {
    if (!isHostChild(thread, host)) continue;
    const { row, kind, bucket, status } = options.classify(thread);
    const ready =
      bucket !== "input" && threadRowLiveState(thread, threadRowTurnOf(status)).ready !== null;
    const key = ready ? "ready" : hostChildGroupKey(thread, kind, bucket);
    const rows = byGroup.get(key) ?? [];
    rows.push(row);
    byGroup.set(key, rows);
  }
  const compare = COMPARE[options.sort];
  return HOST_CHILD_GROUP_ORDER.flatMap((key) => {
    const rows = byGroup.get(key);
    // Hermes has no toSorted; `rows` is this call's own array.
    return rows === undefined
      ? []
      : [{ key, rows: rows.sort((left, right) => compare(left.thread, right.thread)) }];
  });
}

/** What a list is narrowed to; an empty set or query narrows nothing. */
export interface HostChildFilter {
  readonly query: string;
  readonly groups: ReadonlySet<HostChildGroupKey>;
  readonly projectIds: ReadonlySet<string>;
}

/** The sections and rows a filter keeps: a query matches a title or a branch. Sections left with
    no row are dropped, and an untouched section keeps its identity. */
export function filterHostChildren<
  Group extends HostChildGroup<{ readonly thread: HostChildThread }>,
>(groups: ReadonlyArray<Group>, filter: HostChildFilter): ReadonlyArray<Group> {
  const query = filter.query.trim().toLowerCase();
  if (query === "" && filter.groups.size === 0 && filter.projectIds.size === 0) return groups;
  return groups.flatMap((group) => {
    if (filter.groups.size > 0 && !filter.groups.has(group.key)) return [];
    const rows = group.rows.filter(
      ({ thread }) =>
        (filter.projectIds.size === 0 ||
          filter.projectIds.has(thread.projectId) ||
          filter.projectIds.has(`${thread.environmentId}:${thread.projectId}`)) &&
        (query === "" ||
          thread.title.toLowerCase().includes(query) ||
          (thread.branch?.toLowerCase().includes(query) ?? false)),
    );
    if (rows.length === 0) return [];
    return [rows.length === group.rows.length ? group : { ...group, rows }];
  });
}
