/**
 * Marking a section's threads read — see `.fork/customizations.yaml#sidebar-section-mark-read`.
 * Read state is the visited watermark, so this records the visit that opening each thread would,
 * without the open.
 */
import { isHostChild } from "@t3tools/client-runtime/fork-bot-work-roster";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";

import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";

import { resolveSidebarV2CardStatus, type SidebarV2CardStatusKind } from "./sidebarV2CardStatus";

/** The marks a visit clears: the unread Done dot and the woke mark. A thread that failed or waits
    on the owner keeps its mark. */
export function isUnreadMark(kind: SidebarV2CardStatusKind | null): boolean {
  return kind === "done" || kind === "woke";
}

/** The threads whose card draws an unread mark. */
export function unreadThreads(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  localLastVisitedAtById: Readonly<Record<string, string>>,
  now: string,
): ReadonlyArray<EnvironmentThreadShell> {
  return threads.filter((thread) =>
    isUnreadMark(
      resolveSidebarV2CardStatus(thread, {
        lastVisitedAt: resolveThreadLastVisitedAt(
          thread.lastVisitedAt,
          localLastVisitedAtById[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
        ),
        wokeAt: threadWokeAt(thread, { now }),
      }).kind,
    ),
  );
}

/** `threads`, then the `extra` ones it lacks: a shell row is newer than any family copy. */
export function withMissingThreads(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  extra: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyArray<EnvironmentThreadShell> {
  if (extra.length === 0) return threads;
  const known = new Set(threads.map((thread) => `${thread.environmentId}:${thread.id}`));
  return [
    ...threads,
    ...extra.filter((thread) => !known.has(`${thread.environmentId}:${thread.id}`)),
  ];
}

/** Projects or coordinators, and the threads their Threads panels list. */
export function withHostChildren(
  hosts: ReadonlyArray<EnvironmentThreadShell>,
  threads: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyArray<EnvironmentThreadShell> {
  return [
    ...hosts,
    ...threads.filter((thread) =>
      hosts.some((host) =>
        isHostChild(thread, { environmentId: host.environmentId, threadId: host.id }),
      ),
    ),
  ];
}

/** The visit that reads a thread: its last activity, as opening it records, or a later wake. */
export function readVisitAt(thread: EnvironmentThreadShell, now: string): string {
  const wokeAt = threadWokeAt(thread, { now });
  return wokeAt !== null && Date.parse(wokeAt) > Date.parse(thread.updatedAt)
    ? wokeAt
    : thread.updatedAt;
}
