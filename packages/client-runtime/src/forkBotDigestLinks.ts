/**
 * A thread row's pull request chips — see `.fork/customizations.yaml#fork-sprints`: its own pull
 * request, then its other merged ones, for sprint and coordinator rows on web and iOS.
 */
import type { EnvironmentThreadShell } from "./state/models.ts";
import {
  resolveThreadCurrentPullRequestLink,
  threadPullRequestKeysEqual,
  visibleThreadPullRequests,
} from "./threadPullRequests.ts";
import type {
  ThreadLinkedPullRequest,
  ThreadPullRequestLink,
  ThreadPullRequestSnapshot,
} from "@t3tools/contracts";
import { threadPullRequestUpdatedAtMs } from "@t3tools/shared/threadPullRequests";

export interface BotPullRequest {
  readonly url: string;
  readonly number: number;
  /** Its state from a thread's own link; null when only its branch or a line names it. */
  readonly snapshot: ThreadPullRequestSnapshot | null;
  /** The thread's attached or branch pull request this is, whose state the shared summaries hold. */
  readonly branch: ThreadLinkedPullRequest | null;
}

function ownPullRequest(
  shell: EnvironmentThreadShell,
  current: ThreadPullRequestLink | null,
): BotPullRequest | null {
  if (current !== null) {
    return { url: current.url, number: current.number, snapshot: current.snapshot, branch: null };
  }
  const attached = shell.linkedPullRequest ?? shell.branchPullRequest ?? null;
  return attached === null
    ? null
    : { url: attached.url, number: attached.number, snapshot: null, branch: attached };
}

/** A thread row's pull requests: its own (botThreadPullRequest's pick), then its other merged
    ones, newest merge first, so the row keeps showing what the thread already landed. */
export function botThreadRowPullRequests(
  shell: EnvironmentThreadShell,
): ReadonlyArray<BotPullRequest> {
  const current = resolveThreadCurrentPullRequestLink(shell.pullRequests);
  const own = ownPullRequest(shell, current);
  if (own === null) return [];
  const mergedAt = (link: (typeof shell.pullRequests)[number]) => {
    const ms = Date.parse(link.snapshot?.mergedAt ?? "");
    return Number.isNaN(ms) ? threadPullRequestUpdatedAtMs(link) : ms;
  };
  const merged = visibleThreadPullRequests(shell.pullRequests)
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
