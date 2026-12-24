/**
 * A thread row's pull request chips — see `.fork/customizations.yaml#fork-sprints`: its own pull
 * request, then its other merged ones, for sprint and coordinator rows on web and iOS.
 */
import {
  resolveThreadOwnedCurrentPullRequestLink,
  threadOwnedPullRequests,
} from "./forkOwnedPullRequests.ts";
import type { EnvironmentThreadShell } from "./state/models.ts";
import { threadPullRequestKeysEqual, visibleThreadPullRequests } from "./threadPullRequests.ts";
import type {
  ThreadLinkedPullRequest,
  ThreadPullRequestSnapshot,
} from "@t3tools/contracts/threadPullRequest";
import { threadPullRequestUpdatedAtMs } from "@t3tools/shared/threadPullRequests";

export interface BotPullRequest {
  readonly url: string;
  readonly number: number;
  /** Its state from a thread's own link; null when only its branch names it. */
  readonly snapshot: ThreadPullRequestSnapshot | null;
  /** The thread's attached or branch pull request this is, whose state the shared summaries hold. */
  readonly branch: ThreadLinkedPullRequest | null;
  readonly watchingUntilMerge?: boolean;
}

/** A thread row's pull requests: its own, in the composer chip's order (its current link, else
    the one attached to it, else its branch's), then its other merged ones, newest merge first,
    so the row keeps showing what the thread already landed. Only PRs the thread owns: one it
    only watches is another thread's. */
export function botThreadRowPullRequests(
  shell: EnvironmentThreadShell,
): ReadonlyArray<BotPullRequest> {
  const current = resolveThreadOwnedCurrentPullRequestLink(shell);
  // Both are the thread's own: the owner's legacy attachment and its branch's PR; a watch or
  // link_pull_request never sets them.
  const attached = shell.linkedPullRequest ?? shell.branchPullRequest ?? null;
  const own: BotPullRequest | null =
    current !== null
      ? {
          url: current.url,
          number: current.number,
          snapshot: current.snapshot,
          branch: null,
          ...(current.watch?.until === "merged" && { watchingUntilMerge: true }),
        }
      : attached === null
        ? null
        : { url: attached.url, number: attached.number, snapshot: null, branch: attached };
  if (own === null) return [];
  const mergedAt = (link: (typeof shell.pullRequests)[number]) => {
    const ms = Date.parse(link.snapshot?.mergedAt ?? "");
    return Number.isNaN(ms) ? threadPullRequestUpdatedAtMs(link) : ms;
  };
  const merged = visibleThreadPullRequests(threadOwnedPullRequests(shell))
    .filter(
      (link) =>
        link.snapshot?.state === "merged" &&
        (current === null || !threadPullRequestKeysEqual(link, current)),
    )
    .sort((left, right) => mergedAt(right) - mergedAt(left))
    .map((link) => ({ url: link.url, number: link.number, snapshot: link.snapshot, branch: null }));
  return [own, ...merged];
}

/** A row shows its own chip and one merged one; the rest fold into "+N", so the line fits the
    narrowest panel and a phone. */
const BOT_THREAD_ROW_CHIP_LIMIT = 2;

/** The chips a thread row draws and how many fold into its "+N". */
export function botThreadRowChipsShown<Chip>(chips: ReadonlyArray<Chip>): {
  readonly shown: ReadonlyArray<Chip>;
  readonly hidden: number;
} {
  return {
    shown: chips.slice(0, BOT_THREAD_ROW_CHIP_LIMIT),
    hidden: Math.max(0, chips.length - BOT_THREAD_ROW_CHIP_LIMIT),
  };
}
