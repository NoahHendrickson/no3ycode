/**
 * The iOS Threads screen's Sprints and Coordinators sections — see
 * `.fork/customizations.yaml#fork-sprints` and `#fork-coordinator-threads`. The grouped list
 * (mobileStatusGrouping) places them; this counts each host's children: the threads whose Threads
 * panel it is (client-runtime threadParentOf), read from shells only.
 */
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";

import { scopedThreadKey } from "../src/lib/scopedEntities";
import type { SidebarV2StatusBucket } from "./forkStatusGrouping";

export type No3yHostSectionKey = "sprints" | "coordinators";

/** The buckets a host row counts, in the order it shows them: needs you, working, completed. */
export const NO3Y_HOST_COUNT_BUCKETS = ["input", "working", "done"] as const;
type HostCountBucket = (typeof NO3Y_HOST_COUNT_BUCKETS)[number];

export type No3yHostChildCounts = Readonly<Record<HostCountBucket, number>>;

export const NO3Y_NO_HOST_CHILDREN: No3yHostChildCounts = { input: 0, working: 0, done: 0 };

const isCountedBucket = (bucket: SidebarV2StatusBucket): bucket is HostCountBucket =>
  (NO3Y_HOST_COUNT_BUCKETS as ReadonlyArray<string>).includes(bucket);

/** Each host's children by status bucket, keyed by scopedThreadKey. Settled and snoozed children
    are put away, so they count nowhere. */
export function no3yHostChildCounts(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  hostKeys: ReadonlySet<string>,
  options: {
    readonly now: string;
    readonly bucketOf: (thread: EnvironmentThreadShell) => SidebarV2StatusBucket;
  },
): ReadonlyMap<string, No3yHostChildCounts> {
  const counts = new Map<string, Record<HostCountBucket, number>>();
  if (hostKeys.size === 0) return counts;
  for (const thread of threads) {
    if (thread.archivedAt !== null || thread.settledOverride === "settled") continue;
    const parent = threadParentOf(thread);
    if (parent === null) continue;
    const key = scopedThreadKey(thread.environmentId, parent.threadId);
    if (!hostKeys.has(key) || effectiveSnoozed(thread, { now: options.now })) continue;
    const bucket = options.bucketOf(thread);
    if (!isCountedBucket(bucket)) continue;
    const entry = counts.get(key) ?? { ...NO3Y_NO_HOST_CHILDREN };
    entry[bucket] += 1;
    counts.set(key, entry);
  }
  return counts;
}
