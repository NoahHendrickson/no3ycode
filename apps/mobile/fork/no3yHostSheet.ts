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
  hostChildGroupKey,
  isHostChild,
  type HostChildGroup,
  type HostChildGroupKey,
  type HostChildSort,
} from "@t3tools/client-runtime/fork-bot-work-roster";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";
import {
  THREAD_PULL_REQUEST_STAGE_LABELS,
  threadRowLiveState,
  threadRowTurnOf,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";
import { FORK_COORDINATOR_GLYPH } from "@t3tools/shared/forkCoordinatorGlyph";
import { forkThinkingWord } from "@t3tools/shared/forkThinkingWords";
import { isPullRequestWatchTask } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";

import Package04Icon from "@hugeicons/core-free-icons/Package04Icon";
import { resolveThreadListV2Status } from "../src/features/threads/threadListV2";
import type { HugeIconData } from "./HugeIcon";
import {
  SIDEBAR_V2_STATUS_SECTION_LABELS,
  sidebarV2StatusBucketForKind,
  type SidebarV2CardStatusKind,
} from "./forkStatusGrouping";
import { resolveNo3yThreadCardStatusKind } from "./mobileStatusGrouping";

export type No3yHostKind = "sprint" | "coordinator";

/** Each host kind's glyph, as the Mac's sidebar sections and BotHeaderIcon draw it. */
export const NO3Y_HOST_ICONS: Readonly<Record<No3yHostKind, HugeIconData>> = {
  sprint: Package04Icon,
  coordinator: FORK_COORDINATOR_GLYPH,
};

/** A thread whose conversation owns a Threads sheet: a sprint, or a coordinator. */
export function no3yHostKind(
  shell: Pick<EnvironmentThreadShell, "lineage" | "archivedAt"> & {
    readonly source: Pick<EnvironmentThreadShell["source"], "tags">;
  },
): No3yHostKind | null {
  // An archived host is put away, as the Mac's panel treats it (isListedSprint).
  if (shell.archivedAt !== null) return null;
  if (isSprintThread(shell.source)) return "sprint";
  return isForkCoordinatorThread({ tags: shell.source.tags, lineage: shell.lineage })
    ? "coordinator"
    : null;
}

export interface No3yHostThreadRow {
  readonly thread: EnvironmentThreadShell;
  readonly statusKind: SidebarV2CardStatusKind | null;
}

export type No3yHostThreadGroup = HostChildGroup<No3yHostThreadRow>;

/** A section's name: the sidebar's, and Ready to merge as the Mac's ready card says it. */
export function no3yHostGroupLabel(key: HostChildGroupKey): string {
  return key === "ready"
    ? THREAD_PULL_REQUEST_STAGE_LABELS.ready
    : SIDEBAR_V2_STATUS_SECTION_LABELS[key];
}

/** The filter menu's Status choices; Settled stays its own folded section. */
export const NO3Y_HOST_STATUS_FILTERS: ReadonlyArray<{
  readonly id: "all" | Exclude<HostChildGroupKey, "settled">;
  readonly label: string;
}> = [
  { id: "all", label: "All threads" },
  { id: "input", label: "Needs input" },
  { id: "ready", label: THREAD_PULL_REQUEST_STAGE_LABELS.ready },
  { id: "working", label: "Working" },
  { id: "done", label: "Completed" },
  { id: "idle", label: "Idle" },
];

export type No3yHostStatusFilter = (typeof NO3Y_HOST_STATUS_FILTERS)[number]["id"];

type Host = { readonly environmentId: string; readonly threadId: string };

/** The host's children in the Mac panel's sections, read with mobile's status marks. */
export function groupNo3yHostThreads(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  host: Host,
  options: { readonly now: string; readonly sort: HostChildSort },
): ReadonlyArray<No3yHostThreadGroup> {
  return groupHostChildren(threads, host, {
    sort: options.sort,
    classify: (thread) => {
      const statusKind = resolveNo3yThreadCardStatusKind(thread, { now: options.now });
      return {
        row: { thread, statusKind },
        kind: statusKind,
        bucket: sidebarV2StatusBucketForKind(statusKind),
        ready:
          threadRowLiveState(thread, threadRowTurnOf(resolveThreadListV2Status(thread))).ready !==
          null,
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
    // Woke only moves a thread between Completed and Idle, and Ready to merge never takes from
    // Needs input, so neither changes the count.
    const kind = resolveNo3yThreadCardStatusKind(thread, { now: "", wokeAt: null });
    if (hostChildGroupKey(thread, kind, sidebarV2StatusBucketForKind(kind), false) === "input") {
      count += 1;
    }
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
