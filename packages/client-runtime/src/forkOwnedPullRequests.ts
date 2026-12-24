/**
 * Which of a thread's PRs are its own: the only ones its row, row chips and composer next step
 * offer, so a thread never suggests merging another thread's PR — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Shared by web and iOS.
 */
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";

import {
  normalizeThreadPullRequestKey,
  resolveThreadCurrentPullRequestLink,
} from "./threadPullRequests.ts";

interface ThreadPullRequests {
  readonly pullRequests: ReadonlyArray<ThreadPullRequestLink>;
  readonly branch: string | null;
}

/** One it opened (`created`), one the owner linked (`manual`), one on its own branch (opened from
    a shell, then linked with link_pull_request), and the rest of a stack it owns a layer of. A PR
    it only watches or linked for reference (`agent`) belongs to another thread. */
export function threadOwnedPullRequests(
  thread: ThreadPullRequests,
): ReadonlyArray<ThreadPullRequestLink> {
  const own = (link: ThreadPullRequestLink) =>
    link.source === "created" ||
    link.source === "manual" ||
    (thread.branch !== null && link.snapshot?.headBranch === thread.branch);
  // Grouped as resolveThreadPullRequestChains groups native stacks.
  const stackOf = (link: ThreadPullRequestLink) => {
    if (link.stack === null) return null;
    const key = normalizeThreadPullRequestKey(link);
    return `${key.host}/${key.repository}#stack:${link.stack.id}`;
  };
  const stacks = new Set<string>();
  for (const link of thread.pullRequests) {
    const stack = stackOf(link);
    if (stack !== null && own(link)) stacks.add(stack);
  }
  return thread.pullRequests.filter((link) => {
    if (own(link)) return true;
    const stack = stackOf(link);
    return stack !== null && stacks.has(stack);
  });
}

/** The thread's current PR, as the PR chip resolves it, among the PRs it owns. */
export function resolveThreadOwnedCurrentPullRequestLink(
  thread: ThreadPullRequests,
): ThreadPullRequestLink | null {
  return resolveThreadCurrentPullRequestLink(threadOwnedPullRequests(thread));
}

export function threadWatchesUntilMerge(
  thread: ThreadPullRequests,
  link: ThreadPullRequestLink | null,
): boolean {
  return link?.watch?.until === "merged" && threadOwnedPullRequests(thread).includes(link);
}
