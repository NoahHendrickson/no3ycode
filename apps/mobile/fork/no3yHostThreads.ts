/**
 * The iOS Threads screen's Sprints and Coordinators sections — see
 * `.fork/customizations.yaml#fork-sprints` and `#fork-coordinator-threads`. Each host lists oldest
 * first (the Mac sidebar's order) with counts of its children: the threads whose Threads panel it
 * is (client-runtime threadParentOf), read from shells only.
 */
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import { listSidebarCoordinators } from "@t3tools/client-runtime/fork-coordinator-threads";
import { listSidebarSprints } from "@t3tools/client-runtime/fork-sprint-threads";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { threadSearchMatchKey } from "@t3tools/client-runtime/state/thread-search";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import type { EnvironmentId } from "@t3tools/contracts";

import { sidebarV2StatusBucketForKind, type SidebarV2CardStatusKind } from "./forkStatusGrouping";
import { resolveNo3yThreadCardStatusKind } from "./mobileStatusGrouping";

export interface No3yHostChildCounts {
  readonly needsYou: number;
  readonly working: number;
  readonly completed: number;
}

export interface No3yHostRowItem {
  readonly key: string;
  readonly thread: EnvironmentThreadShell;
  readonly statusKind: SidebarV2CardStatusKind | null;
  readonly counts: No3yHostChildCounts;
}

const NO_CHILDREN: No3yHostChildCounts = { needsYou: 0, working: 0, completed: 0 };

const hostKey = (environmentId: string, threadId: string) => `${environmentId}:${threadId}`;

/** Children by status bucket; settled and snoozed children are put away, so they count nowhere. */
function childCountsByHost(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  hostKeys: ReadonlySet<string>,
  now: string,
): ReadonlyMap<string, No3yHostChildCounts> {
  const counts = new Map<string, { needsYou: number; working: number; completed: number }>();
  for (const thread of threads) {
    if (thread.archivedAt !== null || thread.settledOverride === "settled") continue;
    const parent = threadParentOf(thread);
    if (parent === null) continue;
    const key = hostKey(thread.environmentId, parent.threadId);
    if (!hostKeys.has(key) || effectiveSnoozed(thread, { now })) continue;
    const bucket = sidebarV2StatusBucketForKind(resolveNo3yThreadCardStatusKind(thread, { now }));
    if (bucket !== "input" && bucket !== "working" && bucket !== "done") continue;
    let entry = counts.get(key);
    if (entry === undefined) {
      entry = { needsYou: 0, working: 0, completed: 0 };
      counts.set(key, entry);
    }
    if (bucket === "input") entry.needsYou += 1;
    else if (bucket === "working") entry.working += 1;
    else entry.completed += 1;
  }
  return counts;
}

/**
 * The two sections' rows, narrowed by the list's environment, project and search as its threads
 * are. They sit outside the status groups, so a status filter hides them.
 */
export function buildNo3yHostSections(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly environmentId: EnvironmentId | null;
  readonly projectKeys: ReadonlySet<string> | null;
  readonly searchQuery: string;
  readonly matchedThreadKeys: Pick<ReadonlySet<string>, "has">;
  readonly statusFilter: string;
  readonly now: string;
}): {
  readonly sprints: ReadonlyArray<No3yHostRowItem>;
  readonly coordinators: ReadonlyArray<No3yHostRowItem>;
} {
  if (input.statusFilter !== "all") return { sprints: [], coordinators: [] };
  const query = input.searchQuery.trim().toLocaleLowerCase();
  const shown = (thread: EnvironmentThreadShell) =>
    (input.environmentId === null || thread.environmentId === input.environmentId) &&
    (input.projectKeys === null ||
      input.projectKeys.has(`${thread.environmentId}:${thread.projectId}`)) &&
    (query.length === 0 ||
      thread.title.toLocaleLowerCase().includes(query) ||
      input.matchedThreadKeys.has(
        threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id }),
      ));
  const sprints = listSidebarSprints(input.threads).filter(shown);
  const coordinators = listSidebarCoordinators(input.threads).filter(shown);
  if (sprints.length === 0 && coordinators.length === 0) return { sprints: [], coordinators: [] };
  const counts = childCountsByHost(
    input.threads,
    new Set(
      [...sprints, ...coordinators].map((thread) => hostKey(thread.environmentId, thread.id)),
    ),
    input.now,
  );
  const row = (thread: EnvironmentThreadShell): No3yHostRowItem => {
    const key = hostKey(thread.environmentId, thread.id);
    return {
      key,
      thread,
      statusKind: resolveNo3yThreadCardStatusKind(thread, { now: input.now }),
      counts: counts.get(key) ?? NO_CHILDREN,
    };
  };
  return { sprints: sprints.map(row), coordinators: coordinators.map(row) };
}
