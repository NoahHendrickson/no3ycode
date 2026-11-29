/**
 * A sprint's or coordinator's threads on the phone — see
 * `.fork/customizations.yaml#no3y-sprint-threads-sheet`: which thread is a host, its children in
 * the Mac panel's status sections (web custom/bots/botWork groupBotWork and filterBotWork), what
 * the header's Threads badge counts, and each row's words. Shell data only: no row reads a detail.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { backgroundWork } from "@t3tools/client-runtime/fork-background-work";
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";
import { isReasoningSelect } from "@t3tools/client-runtime/model-traits";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { formatSubagentEffort } from "@t3tools/client-runtime/state/thread-execution";
import type { ModelSelection, ServerProvider } from "@t3tools/contracts";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";
import { forkThinkingWord } from "@t3tools/shared/forkThinkingWords";
import { getProviderOptionCurrentLabel, resolveSelectableModel } from "@t3tools/shared/model";
import { isPullRequestWatchTask } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";

import {
  sidebarV2StatusBucketForKind,
  type SidebarV2CardStatusKind,
  type SidebarV2StatusBucket,
} from "./forkStatusGrouping";
import { resolveNo3yThreadCardStatusKind } from "./mobileStatusGrouping";

export type No3yHostKind = "sprint" | "coordinator";

/** A thread whose conversation owns a Threads sheet: a sprint, or a coordinator. */
export function no3yHostKind(
  shell: Pick<EnvironmentThreadShell, "lineage" | "archivedAt"> & {
    readonly source: Pick<EnvironmentThreadShell["source"], "tags">;
  },
): No3yHostKind | null {
  if (isSprintThread(shell.source)) return "sprint";
  return shell.archivedAt === null &&
    isForkCoordinatorThread({ tags: shell.source.tags, lineage: shell.lineage })
    ? "coordinator"
    : null;
}

export type No3yHostGroupKey = Exclude<SidebarV2StatusBucket, "drafts"> | "settled";

const GROUP_ORDER: ReadonlyArray<No3yHostGroupKey> = [
  "input",
  "done",
  "working",
  "idle",
  "settled",
];

export interface No3yHostThreadRow {
  readonly thread: EnvironmentThreadShell;
  readonly statusKind: SidebarV2CardStatusKind | null;
  readonly group: No3yHostGroupKey;
}

export interface No3yHostThreadGroup {
  readonly key: No3yHostGroupKey;
  readonly rows: ReadonlyArray<No3yHostThreadRow>;
}

export type No3yHostSort = "activity" | "newest" | "oldest" | "title";

export const NO3Y_HOST_SORTS: ReadonlyArray<{ readonly id: No3yHostSort; readonly label: string }> =
  [
    { id: "activity", label: "Last activity" },
    { id: "newest", label: "Newest" },
    { id: "oldest", label: "Oldest" },
    { id: "title", label: "Title" },
  ];

/** The filter menu's Status choices; Settled stays its own folded section. */
export const NO3Y_HOST_STATUS_FILTERS: ReadonlyArray<{
  readonly id: "all" | Exclude<No3yHostGroupKey, "settled">;
  readonly label: string;
}> = [
  { id: "all", label: "All threads" },
  { id: "input", label: "Needs input" },
  { id: "working", label: "Working" },
  { id: "done", label: "Completed" },
  { id: "idle", label: "Idle" },
];

export type No3yHostStatusFilter = (typeof NO3Y_HOST_STATUS_FILTERS)[number]["id"];

/** Blocked on the owner now, which a settled thread can become again. */
function asksOwner(kind: SidebarV2CardStatusKind | null): boolean {
  return kind === "approval" || kind === "input" || kind === "request";
}

function activityAt(thread: EnvironmentThreadShell): string {
  return thread.latestUserMessageAt ?? thread.updatedAt;
}

const COMPARE: Record<No3yHostSort, (left: No3yHostThreadRow, right: No3yHostThreadRow) => number> =
  {
    activity: (left, right) => activityAt(right.thread).localeCompare(activityAt(left.thread)),
    newest: (left, right) => right.thread.createdAt.localeCompare(left.thread.createdAt),
    oldest: (left, right) => left.thread.createdAt.localeCompare(right.thread.createdAt),
    title: (left, right) =>
      left.thread.title.localeCompare(right.thread.title, undefined, { sensitivity: "base" }),
  };

function isChildOf(
  thread: EnvironmentThreadShell,
  host: { readonly environmentId: string; readonly threadId: string },
): boolean {
  return (
    thread.environmentId === host.environmentId &&
    thread.archivedAt === null &&
    threadParentOf(thread)?.threadId === host.threadId
  );
}

/** A child's section: settled is put away, a settled failure too, unless it works or asks again. */
function groupOf(thread: EnvironmentThreadShell, kind: SidebarV2CardStatusKind | null) {
  const bucket = sidebarV2StatusBucketForKind(kind);
  if (thread.settledOverride === "settled" && bucket !== "working" && !asksOwner(kind)) {
    return "settled";
  }
  return bucket === "drafts" ? "idle" : bucket;
}

/** The host's children (its bot work, or its delegated children and subagents) in the Mac panel's
    sections, what needs the owner first, each ordered by `sort`; empty sections are left out. */
export function groupNo3yHostThreads(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  host: { readonly environmentId: string; readonly threadId: string },
  options: { readonly now: string; readonly sort: No3yHostSort },
): ReadonlyArray<No3yHostThreadGroup> {
  const byGroup = new Map<No3yHostGroupKey, No3yHostThreadRow[]>();
  for (const thread of threads) {
    if (!isChildOf(thread, host)) continue;
    const statusKind = resolveNo3yThreadCardStatusKind(thread, { now: options.now });
    const group = groupOf(thread, statusKind);
    const rows = byGroup.get(group) ?? [];
    rows.push({ thread, statusKind, group });
    byGroup.set(group, rows);
  }
  return GROUP_ORDER.flatMap((key) => {
    const rows = byGroup.get(key);
    // Hermes has no toSorted; `rows` is this call's own array.
    return rows === undefined ? [] : [{ key, rows: rows.sort(COMPARE[options.sort]) }];
  });
}

export interface No3yHostFilter {
  readonly query: string;
  readonly status: No3yHostStatusFilter;
  readonly projectId: string | null;
}

/** The sections and rows a filter keeps: a query matches a title or a branch; a status keeps its
    one section. Sections left with no row are dropped. */
export function filterNo3yHostThreads(
  groups: ReadonlyArray<No3yHostThreadGroup>,
  filter: No3yHostFilter,
): ReadonlyArray<No3yHostThreadGroup> {
  const query = filter.query.trim().toLowerCase();
  if (query === "" && filter.status === "all" && filter.projectId === null) return groups;
  return groups.flatMap((group) => {
    if (filter.status !== "all" && group.key !== filter.status) return [];
    const rows = group.rows.filter(
      ({ thread }) =>
        (filter.projectId === null || thread.projectId === filter.projectId) &&
        (query === "" ||
          thread.title.toLowerCase().includes(query) ||
          (thread.branch?.toLowerCase().includes(query) ?? false)),
    );
    if (rows.length === 0) return [];
    return [rows.length === group.rows.length ? group : { ...group, rows }];
  });
}

/** The header badge: the host's children in its Needs input section. */
export function countNo3yHostNeedsYou(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  host: { readonly environmentId: string; readonly threadId: string },
): number {
  let count = 0;
  for (const thread of threads) {
    if (!isChildOf(thread, host)) continue;
    // Woke only moves a thread between Completed and Idle, so the clock never changes the count.
    const kind = resolveNo3yThreadCardStatusKind(thread, { now: "", wokeAt: null });
    if (groupOf(thread, kind) === "input") count += 1;
  }
  return count;
}

/** The row's third line from the shell alone: its background work in a few words, else, while it
    works, the thinking word the Mac's working line opens on (the live thought is desktop-only). */
export function no3yHostRowActivity(
  thread: Pick<
    EnvironmentThreadShell,
    "environmentId" | "id" | "latestUserMessageAt" | "pendingBackgroundTasks"
  >,
  statusKind: SidebarV2CardStatusKind | null,
): string | null {
  const { activity } = backgroundWork(
    thread.pendingBackgroundTasks.filter((task) => !isPullRequestWatchTask(task)),
  );
  if (activity !== null) return activity;
  if (statusKind !== "working") return null;
  const key = scopedThreadKey({ environmentId: thread.environmentId, threadId: thread.id });
  return forkThinkingWord(`${key}:${thread.latestUserMessageAt}`);
}

/** The effort the row names (web custom/forkThreadModel.logic): the saved one, else the model's
    own reasoning default; a saved effort the catalog no longer lists stays unnamed. */
export function no3yThreadEffort(
  modelSelection: ModelSelection,
  provider: Pick<ServerProvider, "driver" | "models"> | undefined,
): string | null {
  if (provider === undefined) return null;
  const slug = resolveSelectableModel(provider.driver, modelSelection.model, provider.models);
  const model = provider.models.find((candidate) => candidate.slug === slug);
  const saved = formatSubagentEffort({
    modelSlug: model?.slug ?? slug ?? modelSelection.model,
    modelSelection,
    provider,
  });
  if (saved !== null || model === undefined) return saved;
  const reasoning = model.capabilities?.optionDescriptors?.find(isReasoningSelect);
  if (
    reasoning === undefined ||
    modelSelection.options?.some((option) => option.id === reasoning.id)
  ) {
    return null;
  }
  return getProviderOptionCurrentLabel(reasoning, modelSelection) ?? null;
}
