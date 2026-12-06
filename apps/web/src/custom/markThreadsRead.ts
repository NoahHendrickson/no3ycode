/**
 * Marking a section's threads read — see `.fork/customizations.yaml#sidebar-section-mark-read`.
 * Read state is the visited watermark, so this records the visit that opening each thread would,
 * without the open.
 */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";

import { sidebarV2CardStatusFor, type SidebarV2CardStatusKind } from "./sidebarV2CardStatus";

/** The marks a visit clears: the unread Done dot and the woke mark. A thread that failed or waits
    on the owner keeps its mark. */
export function isUnreadMark(kind: SidebarV2CardStatusKind | null): boolean {
  return kind === "done" || kind === "woke";
}

/** The threads whose card draws an unread mark. A null `now` is a Threads panel's card, which
    never draws woke. */
export function unreadThreads(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  localLastVisitedAtById: Readonly<Record<string, string>>,
  now: string | null,
): ReadonlyArray<EnvironmentThreadShell> {
  return threads.filter((thread) =>
    isUnreadMark(sidebarV2CardStatusFor(thread, localLastVisitedAtById, now).kind),
  );
}

/** The visit that reads a thread: its last activity, as opening it records, or a later wake. */
export function readVisitAt(thread: EnvironmentThreadShell, now: string): string {
  const wokeAt = threadWokeAt(thread, { now });
  return wokeAt !== null && Date.parse(wokeAt) > Date.parse(thread.updatedAt)
    ? wokeAt
    : thread.updatedAt;
}
