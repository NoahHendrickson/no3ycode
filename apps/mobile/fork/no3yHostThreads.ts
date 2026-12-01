/**
 * Home's Sprints and Coordinators rows — see `.fork/customizations.yaml#fork-sprints` and
 * `#no3y-home-sprint-tree`. Each host's children (client-runtime threadParentOf), from shells
 * only: their counts, and the few its row hangs under its arm.
 */
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import { resolveThreadOwnedCurrentPullRequestLink } from "@t3tools/client-runtime/fork-owned-pull-requests";
import { threadPullRequestStage } from "@t3tools/client-runtime/fork-thread-row-live-state";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";

import { scopedThreadKey } from "../src/lib/scopedEntities";
import {
  sidebarV2StatusBucketForKind,
  type SidebarV2CardStatusKind,
  type SidebarV2StatusBucket,
} from "./forkStatusGrouping";

export type No3yHostSectionKey = "sprints" | "coordinators";

/** The buckets a host row counts, in the order it shows them: needs you, working, completed. */
export const NO3Y_HOST_COUNT_BUCKETS = ["input", "working", "done"] as const;
type HostCountBucket = (typeof NO3Y_HOST_COUNT_BUCKETS)[number];

export type No3yHostChildCounts = Readonly<Record<HostCountBucket, number>>;

export const NO3Y_NO_HOST_CHILDREN: No3yHostChildCounts = { input: 0, working: 0, done: 0 };

/** A child the host row's arm points to. */
export interface No3yHostBranch {
  readonly thread: EnvironmentThreadShell;
  readonly statusKind: SidebarV2CardStatusKind | null;
}

/** The children a host row hangs under its arm, and how many of its counted children it leaves
    out. No branches means nothing live, so the row draws no arm. */
export interface No3yHostTree {
  readonly branches: ReadonlyArray<No3yHostBranch>;
  readonly more: number;
}

export const NO3Y_EMPTY_HOST_TREE: No3yHostTree = { branches: [], more: 0 };

export interface No3yHostChildren {
  readonly counts: No3yHostChildCounts;
  readonly tree: No3yHostTree;
}

/** A row's arm holds this many children; the rest are "+N more". */
const BRANCH_LIMIT = 2;

const isCountedBucket = (bucket: SidebarV2StatusBucket): bucket is HostCountBucket =>
  (NO3Y_HOST_COUNT_BUCKETS as ReadonlyArray<string>).includes(bucket);

/** What a child's branch says first: it needs you, then its PR fails or is ready, then it works.
    Null keeps it off the arm. */
function branchRank(child: EnvironmentThreadShell, bucket: HostCountBucket): number | null {
  if (bucket === "input") return 0;
  const stage = threadPullRequestStage(resolveThreadOwnedCurrentPullRequestLink(child)?.snapshot);
  if (stage === "checks-failing" || stage === "ready") return 1;
  return bucket === "working" ? 2 : null;
}

/** Each host's counted children (keyed by scopedThreadKey) by status bucket, and the ones its arm
    points to, newest first within a rank. Settled and snoozed children are put away, so they count
    nowhere. */
export function no3yHostChildren(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  hostKeys: ReadonlySet<string>,
  options: {
    readonly now: string;
    readonly kindOf: (thread: EnvironmentThreadShell) => SidebarV2CardStatusKind | null;
  },
): ReadonlyMap<string, No3yHostChildren> {
  const found = new Map<
    string,
    {
      counts: Record<HostCountBucket, number>;
      ranked: Array<No3yHostBranch & { readonly rank: number }>;
    }
  >();
  if (hostKeys.size === 0) return new Map();
  for (const thread of threads) {
    if (thread.archivedAt !== null || thread.settledOverride === "settled") continue;
    const parent = threadParentOf(thread);
    if (parent === null) continue;
    const key = scopedThreadKey(thread.environmentId, parent.threadId);
    if (!hostKeys.has(key) || effectiveSnoozed(thread, { now: options.now })) continue;
    const statusKind = options.kindOf(thread);
    const bucket = sidebarV2StatusBucketForKind(statusKind);
    if (!isCountedBucket(bucket)) continue;
    const entry = found.get(key) ?? { counts: { ...NO3Y_NO_HOST_CHILDREN }, ranked: [] };
    entry.counts[bucket] += 1;
    const rank = branchRank(thread, bucket);
    if (rank !== null) entry.ranked.push({ thread, statusKind, rank });
    found.set(key, entry);
  }
  const children = new Map<string, No3yHostChildren>();
  for (const [key, { counts, ranked }] of found) {
    ranked.sort(
      (left, right) =>
        left.rank - right.rank || right.thread.updatedAt.localeCompare(left.thread.updatedAt),
    );
    const branches = ranked
      .slice(0, BRANCH_LIMIT)
      .map(({ thread, statusKind }) => ({ thread, statusKind }));
    const counted = counts.input + counts.working + counts.done;
    children.set(key, {
      counts,
      tree:
        branches.length === 0
          ? NO3Y_EMPTY_HOST_TREE
          : { branches, more: counted - branches.length },
    });
  }
  return children;
}
