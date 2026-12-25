/** Mobile status-grouped thread list, search/filter/sort pipeline, nav state, and peek selectors. */
import { isSprintThread, listSidebarSprints } from "@t3tools/client-runtime/fork-sprint-threads";
import type { HomeProjectScope } from "@t3tools/client-runtime/state/home-project-scopes";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { sortInboxThreadsByReturn } from "@t3tools/client-runtime/state/thread-inbox";
import {
  filterSearchableThreads,
  threadSearchMatchKey,
  threadSearchSubject,
} from "@t3tools/client-runtime/state/thread-search";
import {
  canSnooze,
  effectiveSnoozed,
  snoozeWakeLabel,
} from "@t3tools/client-runtime/state/thread-settled";
import {
  getThreadSortTimestamp,
  resolveSettledThreadTimestamp,
  resolveThreadActivityTimestamp,
  sortPinnedThreadsByOrderKey,
  sortSettledThreads,
} from "@t3tools/client-runtime/state/thread-sort";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { isForkBotThread } from "@t3tools/shared/forkBotTags";
import { foldSearchQuery, rankSearchItems, scoreThreadSearch } from "@t3tools/shared/paletteSearch";
import * as DateTime from "effect/DateTime";

import { filterForkRosterVisibleThreads } from "./forkRosterVisibility";
import { isScheduledRunOffSidebar } from "./forkRosterVisibility";
import { isNo3yChatThread } from "./no3yChatRule";
import {
  NO3Y_EMPTY_HOST_TREE,
  NO3Y_HOST_COUNT_BUCKETS,
  NO3Y_NO_HOST_CHILDREN,
  no3yHostChildren,
  type No3yHostChildCounts,
  type No3yHostTree,
} from "./no3yHostThreads";
import {
  groupSidebarV2StatusSections,
  partitionForkStatusShelves,
  resolveSidebarV2CardStatusKind,
  sidebarV2StatusBucketForKind,
  type SidebarV2CardStatusKind,
  type SidebarV2CompletedHoldTracker,
  type SidebarV2StatusBucket,
  type SidebarV2StatusHeaderKey,
  type SidebarV2StatusSectionKey,
} from "./forkStatusGrouping";

import { scopedThreadKey } from "../src/lib/scopedEntities";
import type { PendingNewTask } from "../src/state/use-pending-new-tasks";
import { isDraftThreadRoute } from "../src/features/threads/thread-route-state";
import {
  resolveThreadListStatus,
  resolveThreadListWokeAt,
  threadHasUnseenCompletion,
  type ThreadListItem,
} from "@t3tools/client-runtime/state/thread-list";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import type { ThreadMoveAvailability } from "@t3tools/client-runtime/state/thread-order";
import { mSource } from "gt-react-native";

export type No3yStatusFilter = "all" | SidebarV2StatusBucket;
export type No3yThreadSortOrder = "status" | "updated_at" | "created_at";
/** What the active threads are sectioned by, as the Mac's Group by. */
export type No3yThreadGrouping = "status" | "folder" | "none";
export type No3yNavItemId = "threads" | "automations" | "newAgent" | "chat" | "settings";

export const NO3Y_STATUS_FILTER_OPTIONS: ReadonlyArray<{
  readonly id: No3yStatusFilter;
  readonly label: string;
}> = [
  { id: "all", label: "All statuses" },
  { id: "input", label: "Needs input" },
  { id: "done", label: "Completed" },
  { id: "working", label: "Working" },
  { id: "idle", label: "Idle" },
  { id: "drafts", label: "Drafts" },
];

export const NO3Y_THREAD_SORT_OPTIONS: ReadonlyArray<{
  readonly id: No3yThreadSortOrder;
  readonly label: string;
}> = [
  { id: "status", label: "Default (Mac order)" },
  { id: "updated_at", label: "Recently updated" },
  { id: "created_at", label: "Newest created" },
];

export const NO3Y_THREAD_GROUPING_OPTIONS: ReadonlyArray<{
  readonly id: No3yThreadGrouping;
  readonly label: string;
}> = [
  { id: "status", label: "Status" },
  { id: "folder", label: "Folder" },
  { id: "none", label: "None" },
];

/** A thread tagged `bot` alone is unread while the server's latest report (which skips quiet
    wakes) is newer than the last visit, as the Mac's hasUnreadBotReport; never opened reads as
    read. Sprints keep the ordinary rule their host section has always used. */
function hasUnreadBotReport(thread: EnvironmentThreadShell): boolean {
  const report = thread.source.latestVisibleMessage;
  if (report == null || thread.lastVisitedAt == null) return false;
  const visitedAt = Date.parse(thread.lastVisitedAt);
  return Number.isNaN(visitedAt) || DateTime.toEpochMillis(report.updatedAt) > visitedAt;
}

export function resolveNo3yThreadCardStatusKind(
  thread: EnvironmentThreadShell,
  options: {
    readonly now: string;
    readonly wokeAt?: string | null;
    /** The thread's status, when the caller already read it. */
    readonly status?: ReturnType<typeof resolveThreadListStatus>;
  },
): SidebarV2CardStatusKind | null {
  const status = options.status ?? resolveThreadListStatus(thread);
  const isUnread =
    status === "ready" &&
    (isForkBotThread(thread.source.tags) && !isSprintThread(thread.source)
      ? hasUnreadBotReport(thread)
      : threadHasUnseenCompletion(thread));
  const wokeAt =
    options.wokeAt !== undefined
      ? options.wokeAt
      : resolveThreadListWokeAt(thread, { now: options.now });
  return resolveSidebarV2CardStatusKind({
    status,
    isUnread,
    isWoke: wokeAt !== null,
    hasPendingBackgroundTasks: thread.pendingBackgroundTasks.length > 0,
  });
}

export interface No3yStatusSectionHeaderItem {
  readonly type: "no3y-section-header";
  readonly key: string;
  readonly section: SidebarV2StatusHeaderKey;
  readonly count: number;
  readonly collapsed: boolean;
  readonly isFirst: boolean;
  readonly disabled: boolean;
}

/** A folder's header, or the "Threads" one over ungrouped threads (no3y-thread-grouping). */
export interface No3yThreadGroupHeaderItem {
  readonly type: "no3y-group-header";
  readonly key: string;
  readonly section: No3yThreadGroupKey;
  readonly title: string;
  /** Null over ungrouped threads, and over threads whose folder is gone or still loading. */
  readonly folder: HomeProjectScope | null;
  readonly count: number;
  readonly collapsed: boolean;
  readonly isFirst: boolean;
}

export interface No3yPendingListItem {
  readonly type: "no3y-pending";
  readonly key: string;
  readonly pendingTask: PendingNewTask;
}

export interface No3yThreadListItem {
  readonly type: "no3y-thread";
  readonly key: string;
  readonly item: ThreadListItem;
  readonly statusKind: SidebarV2CardStatusKind | null;
  readonly statusSection: SidebarV2StatusBucket | undefined;
  /** Under its folder's header, which already names the folder. */
  readonly folderHidden: boolean;
  readonly snoozeWakeLabelText: string | undefined;
  readonly timeLabel: string;
  readonly snoozePresetMinute: string | undefined;
  readonly hasQueuedMessages: boolean;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
}

/** The Projects header (no3yHostThreads), above the status sections. */
export interface No3yHostSectionHeaderItem {
  readonly type: "no3y-host-header";
  readonly key: string;
  readonly count: number;
  readonly collapsed: boolean;
  readonly isFirst: boolean;
}

export interface No3yHostListItem {
  readonly type: "no3y-host";
  readonly key: string;
  readonly thread: EnvironmentThreadShell;
  readonly statusKind: SidebarV2CardStatusKind | null;
  readonly counts: No3yHostChildCounts;
  readonly tree: No3yHostTree;
}

/* fork:begin no3y-projects-grid — see .fork/customizations.yaml#no3y-projects-grid */
/** Up to four projects drawn as tiles, when Home shows its Projects as a grid. */
export interface No3yProjectsGridRowItem {
  readonly type: "no3y-projects-grid-row";
  readonly key: string;
  readonly hosts: ReadonlyArray<No3yHostListItem>;
}

export const NO3Y_PROJECTS_GRID_COLUMNS = 4;
/* fork:end no3y-projects-grid */

/** `threads` holds the ungrouped threads; a folder's key follows its prefix. */
export type No3yThreadGroupKey = "threads" | `folder:${string}`;

/** The sections the home folds: the status sections, Pinned, Projects, and the thread groups. */
export type No3yListSectionKey = SidebarV2StatusSectionKey | "sprints" | No3yThreadGroupKey;

export type No3yStatusGroupedListItem =
  | No3yStatusSectionHeaderItem
  | No3yThreadGroupHeaderItem
  | No3yHostSectionHeaderItem
  | No3yHostListItem
  | No3yProjectsGridRowItem
  | No3yPendingListItem
  | No3yThreadListItem;

export interface No3yStatusGroupedListResult {
  readonly items: ReadonlyArray<No3yStatusGroupedListItem>;
  readonly listedSettledThreads: ReadonlyArray<EnvironmentThreadShell>;
  readonly hiddenSettledCount: number;
  readonly settledCount: number;
  readonly contentOnlyThreadKeys: ReadonlySet<string>;
}

function parseTimestampMs(isoDate: string): number {
  const parsed = Date.parse(isoDate);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function sortThreadsByTimestamp(
  threads: readonly EnvironmentThreadShell[],
  sortOrder: Exclude<No3yThreadSortOrder, "status">,
): EnvironmentThreadShell[] {
  return [...threads].sort((left, right) => {
    const delta =
      getThreadSortTimestamp(right, sortOrder) - getThreadSortTimestamp(left, sortOrder);
    if (delta !== 0) return delta;
    return left.id.localeCompare(right.id);
  });
}

function resolveRowTimeLabel(
  item: ThreadListItem,
  statusKind: SidebarV2CardStatusKind | null,
  hasSnoozeWakeLabel: boolean,
): string {
  if (hasSnoozeWakeLabel) return "";
  if (item.variant === "card" && statusKind === "working") return "";
  const settledTimestamp =
    item.variant === "slim" && !item.snoozed ? resolveSettledThreadTimestamp(item.thread) : null;
  return formatCompactRelativeTime(
    settledTimestamp ?? resolveThreadActivityTimestamp(item.thread) ?? item.thread.createdAt,
    mSource,
  );
}

export function no3yStatusGroupedItemsAreEqual(
  previous: No3yStatusGroupedListItem,
  next: No3yStatusGroupedListItem,
): boolean {
  if (previous.type !== next.type || previous.key !== next.key) return false;
  switch (next.type) {
    case "no3y-section-header":
      return (
        previous.type === "no3y-section-header" &&
        previous.section === next.section &&
        previous.count === next.count &&
        previous.collapsed === next.collapsed &&
        previous.isFirst === next.isFirst &&
        previous.disabled === next.disabled
      );
    case "no3y-group-header":
      return (
        previous.type === "no3y-group-header" &&
        previous.title === next.title &&
        previous.folder === next.folder &&
        previous.count === next.count &&
        previous.collapsed === next.collapsed &&
        previous.isFirst === next.isFirst
      );
    case "no3y-host-header":
      return (
        previous.type === "no3y-host-header" &&
        previous.count === next.count &&
        previous.collapsed === next.collapsed &&
        previous.isFirst === next.isFirst
      );
    case "no3y-host":
      return (
        previous.type === "no3y-host" &&
        previous.thread === next.thread &&
        previous.statusKind === next.statusKind &&
        NO3Y_HOST_COUNT_BUCKETS.every(
          (bucket) => previous.counts[bucket] === next.counts[bucket],
        ) &&
        previous.tree.more === next.tree.more &&
        previous.tree.branches.length === next.tree.branches.length &&
        previous.tree.branches.every(
          (branch, index) =>
            branch.thread === next.tree.branches[index]?.thread &&
            branch.statusKind === next.tree.branches[index]?.statusKind,
        )
      );
    case "no3y-projects-grid-row":
      return (
        previous.type === "no3y-projects-grid-row" &&
        previous.hosts.length === next.hosts.length &&
        previous.hosts.every((host, index) => {
          const nextHost = next.hosts[index];
          return nextHost !== undefined && no3yStatusGroupedItemsAreEqual(host, nextHost);
        })
      );
    case "no3y-pending":
      return previous.type === "no3y-pending" && previous.pendingTask === next.pendingTask;
    case "no3y-thread":
      return (
        previous.type === "no3y-thread" &&
        previous.item.thread === next.item.thread &&
        previous.item.variant === next.item.variant &&
        previous.item.snoozed === next.item.snoozed &&
        previous.item.pinned === next.item.pinned &&
        previous.item.wokeAt === next.item.wokeAt &&
        previous.statusKind === next.statusKind &&
        previous.statusSection === next.statusSection &&
        previous.folderHidden === next.folderHidden &&
        previous.snoozeWakeLabelText === next.snoozeWakeLabelText &&
        previous.timeLabel === next.timeLabel &&
        previous.snoozePresetMinute === next.snoozePresetMinute &&
        previous.hasQueuedMessages === next.hasQueuedMessages &&
        previous.canMoveUp === next.canMoveUp &&
        previous.canMoveDown === next.canMoveDown
      );
  }
}

interface ThreadGroup {
  readonly section: No3yThreadGroupKey;
  readonly title: string;
  readonly folder: HomeProjectScope | null;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
}

/** Sorted threads by folder, in the folders' order; folders with no threads are left out. */
function groupThreadsByFolder(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  folders: ReadonlyArray<HomeProjectScope>,
): ThreadGroup[] {
  const folderByProject = new Map(
    folders.flatMap((folder) =>
      folder.projectRefs.map((ref) => [`${ref.environmentId}:${ref.projectId}`, folder] as const),
    ),
  );
  const threadsByFolder = new Map<HomeProjectScope | null, EnvironmentThreadShell[]>();
  for (const thread of threads) {
    const folder = folderByProject.get(`${thread.environmentId}:${thread.projectId}`) ?? null;
    const grouped = threadsByFolder.get(folder);
    if (grouped) grouped.push(thread);
    else threadsByFolder.set(folder, [thread]);
  }
  return [...folders, null].flatMap((folder) => {
    const grouped = threadsByFolder.get(folder);
    if (grouped === undefined) return [];
    return [
      {
        section: `folder:${folder?.key ?? ""}` as const,
        title: folder?.title ?? "Unknown folder",
        folder,
        threads: grouped,
      },
    ];
  });
}

export function buildNo3yStatusGroupedList(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly pendingTasks: ReadonlyArray<PendingNewTask>;
  readonly environmentId: EnvironmentId | null;
  readonly projectRefs: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly projectId: ProjectId;
  }> | null;
  readonly searchQuery: string;
  readonly matchedThreadKeys?: ReadonlySet<string>;
  /** Project titles by `environmentId:projectId` and environment names, which search also matches. */
  readonly projectTitleByKey?: ReadonlyMap<string, string>;
  readonly environmentLabelById?: ReadonlyMap<EnvironmentId, string>;
  readonly statusFilter: No3yStatusFilter;
  readonly sortOrder: No3yThreadSortOrder;
  /** Defaults to status. */
  readonly grouping?: No3yThreadGrouping;
  /** The folders in scope, in list order. With one alone, folder grouping draws no header: it
      would only repeat the folder on screen, as on the Mac. */
  readonly folders?: ReadonlyArray<HomeProjectScope>;
  readonly collapsedSections: ReadonlySet<No3yListSectionKey>;
  readonly snoozedShelfExpanded: boolean;
  readonly settledShelfExpanded: boolean;
  readonly shelfPreferencesLoading?: boolean;
  readonly settledLimit: number;
  readonly now: string;
  readonly nowMs?: number;
  readonly snoozeLabelNow?: string;
  readonly openThreadKey: string | null;
  readonly holds: SidebarV2CompletedHoldTracker;
  readonly returnedAt?: ((thread: EnvironmentThreadShell) => number | undefined) | undefined;
  readonly settlementEnvironmentIds?: ReadonlySet<EnvironmentId>;
  readonly snoozeEnvironmentIds?: ReadonlySet<EnvironmentId>;
  readonly queuedThreadKeys?: ReadonlySet<string>;
  readonly moveAvailability?: ReadonlyMap<string, ThreadMoveAvailability>;
  readonly isListedSettled?: (thread: EnvironmentThreadShell) => boolean;
  readonly unloadedSettledCount?: number;
  /** Exclude chat-tagged threads from the Threads (code) list when true. */
  readonly excludeChatThreads?: boolean;
  readonly sentChatKeys?: ReadonlySet<string>;
  /** Draw the Projects section as rows of four tiles (no3y-projects-grid). A search keeps rows,
      so a message match keeps its excerpt. */
  readonly projectsGrid?: boolean;
}): No3yStatusGroupedListResult {
  const now = input.now;
  const nowMs = input.nowMs ?? Date.parse(now);
  const query = foldSearchQuery(input.searchQuery);
  const projectKeys = input.projectRefs
    ? new Set(input.projectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`))
    : null;
  const queuedThreadKeys = input.queuedThreadKeys?.size ? input.queuedThreadKeys : undefined;

  const inScope = (thread: EnvironmentThreadShell) => {
    if (input.environmentId !== null && thread.environmentId !== input.environmentId) return false;
    if (projectKeys !== null && !projectKeys.has(`${thread.environmentId}:${thread.projectId}`)) {
      return false;
    }
    if (input.excludeChatThreads === true && isNo3yChatThread(thread, input.sentChatKeys)) {
      return false;
    }
    return true;
  };
  const listedThreads = filterForkRosterVisibleThreads(input.threads).filter(inScope);
  // Sprints are bots, which the roster leaves out; they list in their own section.
  const sprintThreads = listSidebarSprints(input.threads).filter(
    (thread) => !isScheduledRunOffSidebar(thread) && inScope(thread),
  );

  // Sprints list in their own section (no3yHostThreads), never among the threads.
  const hostBucketMatches = (thread: EnvironmentThreadShell) =>
    input.statusFilter === "all" ||
    sidebarV2StatusBucketForKind(resolveNo3yThreadCardStatusKind(thread, { now })) ===
      input.statusFilter;
  const pushProjects = (
    items: No3yStatusGroupedListItem[],
    projects: ReadonlyArray<EnvironmentThreadShell>,
  ) => {
    const listed = projects.filter(hostBucketMatches);
    if (listed.length === 0) return;
    const collapsed = input.collapsedSections.has("sprints");
    items.push({
      type: "no3y-host-header",
      key: "no3y-host-section:sprints",
      count: listed.length,
      collapsed,
      isFirst: items.length === 0,
    });
    if (collapsed) return;
    const children = no3yHostChildren(
      input.threads,
      new Set(listed.map((thread) => scopedThreadKey(thread.environmentId, thread.id))),
      { now, kindOf: (thread) => resolveNo3yThreadCardStatusKind(thread, { now }) },
    );
    const hostItems = listed.map((thread): No3yHostListItem => {
      const key = scopedThreadKey(thread.environmentId, thread.id);
      return {
        type: "no3y-host",
        key: `no3y-host:${key}`,
        thread,
        statusKind: resolveNo3yThreadCardStatusKind(thread, { now }),
        counts: children.get(key)?.counts ?? NO3Y_NO_HOST_CHILDREN,
        tree: children.get(key)?.tree ?? NO3Y_EMPTY_HOST_TREE,
      };
    });
    if (input.projectsGrid !== true || query.length > 0) {
      items.push(...hostItems);
      return;
    }
    for (let start = 0; start < hostItems.length; start += NO3Y_PROJECTS_GRID_COLUMNS) {
      items.push({
        type: "no3y-projects-grid-row",
        key: `no3y-projects-grid:${start}`,
        hosts: hostItems.slice(start, start + NO3Y_PROJECTS_GRID_COLUMNS),
      });
    }
  };

  const scopedPendingTasks = input.pendingTasks.filter((pendingTask) => {
    if (input.environmentId !== null && pendingTask.environmentId !== input.environmentId) {
      return false;
    }
    if (
      projectKeys !== null &&
      !projectKeys.has(`${pendingTask.environmentId}:${pendingTask.projectId}`)
    ) {
      return false;
    }
    if (query.length > 0 && !pendingTask.title.toLocaleLowerCase().includes(query)) return false;
    return true;
  });

  const makeThreadListItem = (
    thread: EnvironmentThreadShell,
    options: {
      readonly variant: "card" | "slim";
      readonly snoozed: boolean;
      readonly pinned: boolean;
      readonly statusKind: SidebarV2CardStatusKind | null;
      readonly statusSection: SidebarV2StatusBucket | undefined;
      readonly folderHidden?: boolean;
    },
  ): No3yThreadListItem => {
    const wokeAt = options.variant === "slim" ? null : resolveThreadListWokeAt(thread, { now });
    const item: ThreadListItem = {
      thread,
      variant: options.variant,
      snoozed: options.snoozed,
      pinned: options.pinned,
      wokeAt,
      isLast: false,
    };
    const snoozeWakeLabelText =
      options.snoozed && thread.snoozedUntil != null && input.snoozeLabelNow !== undefined
        ? snoozeWakeLabel(thread.snoozedUntil, { now: input.snoozeLabelNow })
        : undefined;
    const snoozePresetMinute =
      !options.snoozed &&
      input.snoozeLabelNow !== undefined &&
      (input.snoozeEnvironmentIds?.has(thread.environmentId) ?? true) &&
      canSnooze(thread, { now: input.snoozeLabelNow })
        ? input.snoozeLabelNow
        : undefined;
    const move =
      options.variant === "card"
        ? input.moveAvailability?.get(`${thread.environmentId}:${thread.id}`)
        : undefined;
    return {
      type: "no3y-thread",
      key: `no3y-thread:${thread.environmentId}:${thread.id}`,
      item,
      statusKind: options.statusKind,
      statusSection: options.statusSection,
      folderHidden: options.folderHidden === true,
      snoozeWakeLabelText,
      timeLabel: resolveRowTimeLabel(item, options.statusKind, snoozeWakeLabelText !== undefined),
      snoozePresetMinute,
      hasQueuedMessages: queuedThreadKeys?.has(`${thread.environmentId}:${thread.id}`) === true,
      canMoveUp: move?.canMoveUp === true,
      canMoveDown: move?.canMoveDown === true,
    };
  };

  // Search mode: ranked flat matches across shelves, matching Mac & upstream mobile.
  const contentOnlyThreadKeys = new Set<string>();
  if (query.length > 0) {
    const searchable = filterSearchableThreads([...listedThreads, ...sprintThreads]);
    const rankedMatches = rankSearchItems(searchable, (thread, options) =>
      scoreThreadSearch(
        query,
        threadSearchSubject(
          thread,
          input.projectTitleByKey?.get(`${thread.environmentId}:${thread.projectId}`) ?? null,
          input.environmentLabelById?.get(thread.environmentId) ?? null,
        ),
        nowMs,
        {
          ...options,
          picks: false,
        },
      ),
    ).map(({ item }) => item);
    const matchingSet = new Set(rankedMatches);
    const threadByKey = new Map(
      searchable.map((thread) => [
        threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id }),
        thread,
      ]),
    );
    const contentOnly: EnvironmentThreadShell[] = [];
    for (const key of input.matchedThreadKeys ?? []) {
      const thread = threadByKey.get(key);
      if (thread && !matchingSet.has(thread)) {
        contentOnlyThreadKeys.add(key);
        contentOnly.push(thread);
      }
    }
    const results: No3yStatusGroupedListItem[] = [];
    const hostSprints: EnvironmentThreadShell[] = [];
    if (input.statusFilter === "all" || input.statusFilter === "drafts") {
      for (const pendingTask of scopedPendingTasks) {
        results.push({ type: "no3y-pending", key: `no3y-${pendingTask.key}`, pendingTask });
      }
    }
    for (const thread of [...rankedMatches, ...contentOnly]) {
      const supportsSettlement = input.settlementEnvironmentIds?.has(thread.environmentId) ?? true;
      const supportsSnooze = input.snoozeEnvironmentIds?.has(thread.environmentId) ?? true;
      const snoozed = supportsSnooze && effectiveSnoozed(thread, { now });
      const hasQueued = queuedThreadKeys?.has(`${thread.environmentId}:${thread.id}`) === true;
      const settled = supportsSettlement && thread.settledOverride === "settled" && !hasQueued;
      if (isSprintThread(thread.source)) {
        hostSprints.push(thread);
        continue;
      }
      const statusKind = resolveNo3yThreadCardStatusKind(thread, { now });
      const bucket = sidebarV2StatusBucketForKind(statusKind);
      if (input.statusFilter !== "all" && input.statusFilter !== bucket) continue;
      results.push(
        makeThreadListItem(thread, {
          variant: snoozed || settled ? "slim" : "card",
          snoozed,
          pinned: !snoozed && !settled && thread.pinnedAt != null,
          statusKind,
          statusSection: snoozed || settled ? undefined : bucket,
        }),
      );
    }
    const hostItems: No3yStatusGroupedListItem[] = [];
    pushProjects(hostItems, hostSprints);
    return {
      items: [...hostItems, ...results],
      listedSettledThreads: [],
      hiddenSettledCount: 0,
      settledCount: 0,
      contentOnlyThreadKeys,
    };
  }

  // Partition into pinned, active, snoozed, settled.
  const { pinned, active, snoozed, settled } = partitionForkStatusShelves({
    threads: listedThreads,
    now,
    settlementEnvironmentIds: input.settlementEnvironmentIds,
    snoozeEnvironmentIds: input.snoozeEnvironmentIds,
    queuedThreadKeys,
  });

  // Derive card status kind & apply the Completed 5-minute hold tracker.
  const statusKindByKey = new Map<string, SidebarV2CardStatusKind | null>();
  const rawBuckets = new Map<string, SidebarV2StatusBucket>();
  for (const thread of active) {
    const key = `${thread.environmentId}:${thread.id}`;
    const kind = resolveNo3yThreadCardStatusKind(thread, { now });
    statusKindByKey.set(key, kind);
    rawBuckets.set(key, sidebarV2StatusBucketForKind(kind));
  }
  const effectiveBuckets = input.holds.apply({
    buckets: rawBuckets,
    openThreadKey: input.openThreadKey,
    nowMs: Number.isFinite(nowMs) ? nowMs : Date.now(),
  });

  const bucketOf = (thread: EnvironmentThreadShell) =>
    effectiveBuckets.get(`${thread.environmentId}:${thread.id}`) ?? "idle";
  const grouping = input.grouping ?? "status";

  const items: No3yStatusGroupedListItem[] = [];
  const shelfDisabled = input.shelfPreferencesLoading === true;
  const pushHeader = (
    section: SidebarV2StatusHeaderKey,
    count: number,
    collapsed: boolean,
    disabled = false,
  ) => {
    items.push({
      type: "no3y-section-header",
      key: `no3y-section:${section}`,
      section,
      count,
      collapsed,
      isFirst: items.length === 0,
      disabled,
    });
  };

  // 0. Projects, above the status groups as in the iOS kit.
  pushProjects(items, sprintThreads);

  // 1. Drafts (painted above Pinned, matching Mac sidebar).
  if (
    scopedPendingTasks.length > 0 &&
    (input.statusFilter === "all" || input.statusFilter === "drafts")
  ) {
    const collapsed = input.collapsedSections.has("drafts");
    pushHeader("drafts", scopedPendingTasks.length, collapsed);
    if (!collapsed) {
      for (const pendingTask of scopedPendingTasks) {
        items.push({ type: "no3y-pending", key: `no3y-${pendingTask.key}`, pendingTask });
      }
    }
  }

  // 2. Pinned (collapsible status header while status-grouped).
  const orderedPinned =
    input.sortOrder === "status"
      ? sortPinnedThreadsByOrderKey(pinned)
      : sortThreadsByTimestamp(pinned, input.sortOrder);
  const filteredPinned =
    input.statusFilter === "all"
      ? orderedPinned
      : orderedPinned.filter((thread) => {
          const kind = resolveNo3yThreadCardStatusKind(thread, { now });
          return sidebarV2StatusBucketForKind(kind) === input.statusFilter;
        });
  if (filteredPinned.length > 0) {
    const collapsed = input.collapsedSections.has("pinned");
    pushHeader("pinned", filteredPinned.length, collapsed);
    if (!collapsed) {
      for (const thread of filteredPinned) {
        const statusKind = resolveNo3yThreadCardStatusKind(thread, { now });
        items.push(
          makeThreadListItem(thread, {
            variant: "card",
            snoozed: false,
            pinned: true,
            statusKind,
            statusSection: sidebarV2StatusBucketForKind(statusKind),
          }),
        );
      }
    }
  }

  // 3. The active threads. By status: Needs input -> Completed -> Working -> Idle.
  const statusSections =
    grouping === "status"
      ? groupSidebarV2StatusSections({ threads: active, bucketOf, returnedAt: input.returnedAt })
      : [];
  for (const section of statusSections) {
    if (input.statusFilter !== "all" && input.statusFilter !== section.status) continue;
    const collapsed = input.collapsedSections.has(section.status);
    pushHeader(section.status, section.threadCount, collapsed);
    if (!collapsed) {
      const sectionThreads =
        input.sortOrder === "status"
          ? section.threads
          : sortThreadsByTimestamp(section.threads, input.sortOrder);
      for (const thread of sectionThreads) {
        const key = `${thread.environmentId}:${thread.id}`;
        items.push(
          makeThreadListItem(thread, {
            variant: "card",
            snoozed: false,
            pinned: false,
            statusKind: statusKindByKey.get(key) ?? null,
            statusSection: section.status,
          }),
        );
      }
    }
  }

  // By folder, or in one run.
  if (grouping !== "status") {
    const matching = active.filter(
      (thread) => input.statusFilter === "all" || bucketOf(thread) === input.statusFilter,
    );
    const ordered =
      input.sortOrder === "status"
        ? sortInboxThreadsByReturn(matching, input.returnedAt)
        : sortThreadsByTimestamp(matching, input.sortOrder);
    const folders = input.folders ?? [];
    const byFolder = grouping === "folder" && folders.length > 1;
    const groups: ReadonlyArray<ThreadGroup> = byFolder
      ? groupThreadsByFolder(ordered, folders)
      : ordered.length > 0
        ? [{ section: "threads", title: "Threads", folder: null, threads: ordered }]
        : [];
    for (const group of groups) {
      // One run needs a header only to part it from the sections above it.
      const headed = byFolder || items.length > 0;
      const collapsed = headed && input.collapsedSections.has(group.section);
      if (headed) {
        items.push({
          type: "no3y-group-header",
          key: `no3y-group:${group.section}`,
          section: group.section,
          title: group.title,
          folder: group.folder,
          count: group.threads.length,
          collapsed,
          isFirst: items.length === 0,
        });
      }
      if (collapsed) continue;
      for (const thread of group.threads) {
        items.push(
          makeThreadListItem(thread, {
            variant: "card",
            snoozed: false,
            pinned: false,
            statusKind: statusKindByKey.get(`${thread.environmentId}:${thread.id}`) ?? null,
            statusSection: bucketOf(thread),
            folderHidden: byFolder,
          }),
        );
      }
    }
  }

  // 4. Snoozed & Settled shelves (shown when not filtering to a single active status bucket).
  const showShelves = input.statusFilter === "all";
  const orderedSnoozed = [...snoozed].sort(
    (left, right) =>
      parseTimestampMs(left.snoozedUntil ?? "") - parseTimestampMs(right.snoozedUntil ?? ""),
  );
  if (showShelves && orderedSnoozed.length > 0) {
    pushHeader("snoozed", orderedSnoozed.length, !input.snoozedShelfExpanded, shelfDisabled);
    if (input.snoozedShelfExpanded) {
      for (const thread of orderedSnoozed) {
        items.push(
          makeThreadListItem(thread, {
            variant: "slim",
            snoozed: true,
            pinned: false,
            statusKind: null,
            statusSection: undefined,
          }),
        );
      }
    }
  }

  const orderedSettled =
    input.sortOrder === "status"
      ? sortSettledThreads(settled)
      : sortThreadsByTimestamp(settled, input.sortOrder);
  const listedSettled =
    input.isListedSettled === undefined
      ? orderedSettled
      : orderedSettled.filter(input.isListedSettled);
  const settledTotal = orderedSettled.length + (input.unloadedSettledCount ?? 0);
  const pagedSettled =
    listedSettled.length > input.settledLimit
      ? listedSettled.slice(0, input.settledLimit)
      : listedSettled;

  if (showShelves && settledTotal > 0) {
    pushHeader("settled", settledTotal, !input.settledShelfExpanded, shelfDisabled);
    if (input.settledShelfExpanded) {
      for (const thread of pagedSettled) {
        items.push(
          makeThreadListItem(thread, {
            variant: "slim",
            snoozed: false,
            pinned: false,
            statusKind: null,
            statusSection: undefined,
          }),
        );
      }
    }
  }

  return {
    items,
    listedSettledThreads: listedSettled,
    hiddenSettledCount: showShelves ? Math.max(0, settledTotal - pagedSettled.length) : 0,
    settledCount: settledTotal,
    contentOnlyThreadKeys,
  };
}

export interface No3yNavPeekEntry {
  readonly key: string;
  readonly thread: EnvironmentThreadShell;
  readonly statusKind: SidebarV2CardStatusKind | null;
}

/**
 * Unarchived threads launched by an automation (stamped with `scheduledTaskId`),
 * ordered newest activity first, for the Automations screen and its peek list.
 */
export function listNo3yAutomationRunThreads(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly environmentIds?: ReadonlySet<EnvironmentId> | null;
  readonly projectKeys?: ReadonlySet<string> | null;
}): ReadonlyArray<EnvironmentThreadShell> {
  return input.threads
    .filter((thread) => {
      if (thread.archivedAt !== null || !isListedThreadLineage(thread.lineage)) return false;
      if (thread.source.scheduledTaskId === undefined) return false;
      if (input.environmentIds != null && !input.environmentIds.has(thread.environmentId)) {
        return false;
      }
      if (
        input.projectKeys != null &&
        !input.projectKeys.has(`${thread.environmentId}:${thread.projectId}`)
      ) {
        return false;
      }
      return true;
    })
    .sort(
      (left, right) =>
        getThreadSortTimestamp(right, "updated_at") - getThreadSortTimestamp(left, "updated_at"),
    );
}

/** Dock items with a long-press peek; New agent and Settings have none. */
export function hasNo3yNavPeek(item: No3yNavItemId): boolean {
  return item === "threads" || item === "automations" || item === "chat";
}

/** Threads peek order: needs you, then running, then unseen completions, then the rest. */
function threadsPeekRank(statusKind: SidebarV2CardStatusKind | null): number {
  switch (sidebarV2StatusBucketForKind(statusKind)) {
    case "input":
      return 0;
    case "working":
      return 1;
    case "done":
      return 2;
    default:
      return 3;
  }
}

function peekEntry(thread: EnvironmentThreadShell, now: string): No3yNavPeekEntry {
  return {
    key: `${thread.environmentId}:${thread.id}`,
    thread,
    statusKind: resolveNo3yThreadCardStatusKind(thread, { now }),
  };
}

const byNewestActivity = (left: EnvironmentThreadShell, right: EnvironmentThreadShell) =>
  getThreadSortTimestamp(right, "updated_at") - getThreadSortTimestamp(left, "updated_at");

/** Pure selector for the long-press peek card above each dock item. */
export function selectNo3yNavPeekItems(input: {
  readonly item: No3yNavItemId;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly sentChatKeys: ReadonlySet<string>;
  readonly now: string;
  readonly limit?: number;
}): ReadonlyArray<No3yNavPeekEntry> {
  const limit = input.limit ?? 5;

  if (input.item === "threads") {
    return filterForkRosterVisibleThreads(input.threads)
      .filter(
        (thread) =>
          !isNo3yChatThread(thread, input.sentChatKeys) &&
          thread.settledOverride !== "settled" &&
          !effectiveSnoozed(thread, { now: input.now }),
      )
      .map((thread) => peekEntry(thread, input.now))
      .sort(
        (left, right) =>
          threadsPeekRank(left.statusKind) - threadsPeekRank(right.statusKind) ||
          byNewestActivity(left.thread, right.thread),
      )
      .slice(0, limit);
  }

  if (input.item === "automations") {
    return listNo3yAutomationRunThreads({ threads: input.threads })
      .slice(0, limit)
      .map((thread) => peekEntry(thread, input.now));
  }

  if (input.item === "chat") {
    return listNo3yChatThreads({ ...input, searchQuery: "" })
      .slice(0, limit)
      .map((thread) => peekEntry(thread, input.now));
  }

  return [];
}

/** The Chat screen's list and its peek: the roster's chats, newest activity first, by title. */
export function listNo3yChatThreads(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly sentChatKeys: ReadonlySet<string>;
  readonly searchQuery: string;
}): ReadonlyArray<EnvironmentThreadShell> {
  const query = input.searchQuery.trim().toLocaleLowerCase();
  return filterForkRosterVisibleThreads(input.threads)
    .filter(
      (thread) =>
        isNo3yChatThread(thread, input.sentChatKeys) &&
        (query.length === 0 || thread.title.toLocaleLowerCase().includes(query)),
    )
    .sort(byNewestActivity);
}

interface RouteLike {
  readonly name: string;
  readonly params?: object | undefined;
}

const AUTOMATIONS_ROUTES = new Set([
  "SettingsScheduledTasks",
  "SettingsScheduledTaskNew",
  "SettingsScheduledTaskEdit",
  "SettingsScheduledTaskBranch",
  "SettingsScheduledTaskThread",
  "SettingsScheduledTaskModel",
]);

/** Settings routes presented as modals, which belong to no dock item. */
const SETTINGS_MODAL_ROUTES = new Set(["SettingsAuth", "SettingsWaitlist", "SettingsLegal"]);

/**
 * Which dock item should read as active for the current stack; Settings has none. Home reads
 * its own tab (fork/no3yHomeTabs.ts), and so does a thread pushed over it.
 */
export function resolveActiveNo3yNavItem(
  routes: readonly RouteLike[],
  homeTab: Exclude<No3yNavItemId, "settings"> = "threads",
): No3yNavItemId | null {
  const top = routes.at(-1);
  if (!top || top.name === "Home") return homeTab;
  if (AUTOMATIONS_ROUTES.has(top.name)) return "automations";
  if (top.name === "NewTaskProject" || top.name.startsWith("NewTask") || isDraftThreadRoute(top)) {
    return "newAgent";
  }
  if (top.name === "No3yProjectThreads") return "threads";
  if (top.name === "Thread") return routes.at(-2)?.name === "Home" ? homeTab : "threads";
  if (top.name.startsWith("Settings") && !SETTINGS_MODAL_ROUTES.has(top.name)) return "settings";
  return null;
}
