/**
 * A sprint's or coordinator's threads on the phone — see
 * `.fork/customizations.yaml#no3y-sprint-threads-sheet`: which thread is a host, its children in
 * the Mac panel's sections (client-runtime groupHostChildren, with mobile's status marks), the
 * header badge, and the row's third line. Shell data only: no row reads a detail.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { backgroundWork } from "@t3tools/client-runtime/fork-background-work";
import {
  filterHostChildren,
  groupHostChildren,
  HOST_CHILD_GROUP_LABELS,
  HOST_CHILD_GROUP_ORDER,
  hostChildGroupKey,
  isHostChild,
  type HostChildGroup,
  type HostChildGroupKey,
  type HostChildSort,
} from "@t3tools/client-runtime/fork-bot-work-roster";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";
import { FORK_COORDINATOR_GLYPH } from "@t3tools/shared/forkCoordinatorGlyph";
import { forkThinkingWord } from "@t3tools/shared/forkThinkingWords";
import { isPullRequestWatchTask } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";

import StructureFolderIcon from "@hugeicons/core-free-icons/StructureFolderIcon";
import { resolveThreadListV2Status } from "../src/features/threads/threadListV2";
import type { HugeIconData } from "./HugeIcon";
import { sidebarV2StatusBucketForKind, type SidebarV2CardStatusKind } from "./forkStatusGrouping";
import { resolveNo3yThreadCardStatusKind } from "./mobileStatusGrouping";

export type No3yHostKind = "sprint" | "coordinator";

/** Each host kind's glyph, as the Mac's sidebar sections and BotHeaderIcon draw it. */
export const NO3Y_HOST_ICONS: Readonly<Record<No3yHostKind, HugeIconData>> = {
  sprint: StructureFolderIcon,
  coordinator: FORK_COORDINATOR_GLYPH,
};

export function no3yHostThreadsRoute(kind: No3yHostKind) {
  return kind === "sprint" ? "No3yProjectThreads" : "No3yHostThreads";
}

/** A thread whose conversation owns a Threads list: a sprint, or a coordinator. */
export function no3yHostKind(
  shell: Pick<EnvironmentThreadShell, "lineage" | "archivedAt"> & {
    readonly source: Pick<EnvironmentThreadShell["source"], "tags" | "delegatedFrom">;
  },
): No3yHostKind | null {
  // An archived host is put away, as the Mac's panel treats it (isListedSprint).
  if (shell.archivedAt !== null) return null;
  if (isSprintThread(shell.source)) return "sprint";
  return isForkCoordinatorThread({
    tags: shell.source.tags,
    delegatedFrom: shell.source.delegatedFrom,
    lineage: shell.lineage,
  })
    ? "coordinator"
    : null;
}

export interface No3yHostThreadRow {
  readonly thread: EnvironmentThreadShell;
  readonly statusKind: SidebarV2CardStatusKind | null;
}

export type No3yHostThreadGroup = HostChildGroup<No3yHostThreadRow>;

/** The filter menu's Status choices; Settled stays its own folded section. */
export const NO3Y_HOST_STATUS_FILTERS: ReadonlyArray<{
  readonly id: "all" | Exclude<HostChildGroupKey, "settled">;
  readonly label: string;
}> = [
  { id: "all", label: "All threads" },
  ...HOST_CHILD_GROUP_ORDER.flatMap((key) =>
    key === "settled" ? [] : [{ id: key, label: HOST_CHILD_GROUP_LABELS[key] }],
  ),
];

export type No3yHostStatusFilter = (typeof NO3Y_HOST_STATUS_FILTERS)[number]["id"];

type Host = { readonly environmentId: string; readonly threadId: string };

function hostSectionKey(host: ScopedThreadRef, key: HostChildGroupKey) {
  return `${scopedThreadKey(host)}:${key}`;
}

export function hostSectionFolded(
  saved: readonly string[],
  host: ScopedThreadRef,
  key: HostChildGroupKey,
) {
  return saved.includes(hostSectionKey(host, key)) !== (key === "settled");
}

export function toggleHostSection(
  saved: readonly string[],
  host: ScopedThreadRef,
  key: HostChildGroupKey,
) {
  const id = hostSectionKey(host, key);
  return saved.includes(id) ? saved.filter((entry) => entry !== id) : [...saved, id];
}

/** The host's children in the Mac panel's sections, read with mobile's status marks. */
export function groupNo3yHostThreads(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  host: Host,
  options: { readonly now: string; readonly sort: HostChildSort },
): ReadonlyArray<No3yHostThreadGroup> {
  return groupHostChildren(threads, host, {
    sort: options.sort,
    classify: (thread) => {
      const status = resolveThreadListV2Status(thread);
      const statusKind = resolveNo3yThreadCardStatusKind(thread, { now: options.now, status });
      return {
        row: { thread, statusKind },
        kind: statusKind,
        bucket: sidebarV2StatusBucketForKind(statusKind),
        status,
      };
    },
  });
}

/** The sheet's one status and one project choice, as the shared filter's sets. */
export function filterNo3yHostThreads(
  groups: ReadonlyArray<No3yHostThreadGroup>,
  filter: {
    readonly query: string;
    readonly status: No3yHostStatusFilter;
    readonly projectId: string | null;
  },
): ReadonlyArray<No3yHostThreadGroup> {
  return filterHostChildren(groups, {
    query: filter.query,
    groups: new Set(filter.status === "all" ? [] : [filter.status]),
    projectIds: new Set(filter.projectId === null ? [] : [filter.projectId]),
  });
}

/** The header badge: the host's children in its Needs input section. */
export function countNo3yHostNeedsYou(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  host: Host,
): number {
  let count = 0;
  for (const thread of threads) {
    if (!isHostChild(thread, host)) continue;
    // Woke only moves a thread between Completed and Idle, so the clock never changes the count.
    const kind = resolveNo3yThreadCardStatusKind(thread, { now: "", wokeAt: null });
    if (hostChildGroupKey(thread, kind, sidebarV2StatusBucketForKind(kind)) === "input") count += 1;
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
