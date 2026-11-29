/**
 * What a digest line links, resolved against the threads in memory — see
 * `.fork/customizations.yaml#fork-bot-digest`: each linked thread, and each pull request the line
 * names or a linked thread has, with the thread it belongs to and what is known of its state.
 */
import type { EnvironmentThreadShell } from "./state/models.ts";
import { sourceControlClients } from "./sourceControlClients.ts";
import {
  resolveThreadCurrentPullRequestLink,
  threadPullRequestKeysEqual,
  visibleThreadPullRequests,
} from "./threadPullRequests.ts";
import type {
  EnvironmentId,
  ThreadLinkedPullRequest,
  ThreadPullRequestLink,
  ThreadPullRequestSnapshot,
} from "@t3tools/contracts";
import { type ThreadLink, threadLinkCandidates } from "@t3tools/shared/threadLinks";
import { threadPullRequestUpdatedAtMs } from "@t3tools/shared/threadPullRequests";

import type { BotDigestItem } from "./forkBotDigest.ts";

export interface BotPullRequest {
  readonly url: string;
  readonly number: number;
  /** Its state from a thread's own link; null when only its branch or a line names it. */
  readonly snapshot: ThreadPullRequestSnapshot | null;
  /** The thread's attached or branch pull request this is, whose state the shared summaries hold. */
  readonly branch: ThreadLinkedPullRequest | null;
}

export interface BotDigestLinks {
  readonly threads: ReadonlyArray<{
    readonly link: ThreadLink;
    /** The bot's words for it, which name it when it does not resolve. */
    readonly label: string;
    readonly shell: EnvironmentThreadShell | undefined;
  }>;
  readonly pullRequests: ReadonlyArray<
    BotPullRequest & { readonly thread: EnvironmentThreadShell | undefined }
  >;
}

/** A thread's pull request in the composer chip's order: its current link, else the one attached
    to it, else its branch's. */
function botThreadPullRequest(shell: EnvironmentThreadShell): BotPullRequest | null {
  return ownPullRequest(shell, resolveThreadCurrentPullRequestLink(shell.pullRequests));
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

function pullRequestsOf(shell: EnvironmentThreadShell): ReadonlyArray<BotPullRequest> {
  // A pull request the owner took off the thread neither belongs to it nor speaks for it.
  const linked = visibleThreadPullRequests(shell.pullRequests).map((pullRequest) => ({
    url: pullRequest.url,
    number: pullRequest.number,
    snapshot: pullRequest.snapshot,
    branch: null,
  }));
  const branch = shell.branchPullRequest;
  return branch == null
    ? linked
    : [...linked, { url: branch.url, number: branch.number, snapshot: null, branch }];
}

/** One pull request however its URL is written: a deep link names the same one. */
const samePullRequest = (a: string, b: string) => sourceControlClients.isSameChangeRequest(a, b);

export function resolveBotDigestLinks(
  item: BotDigestItem,
  shells: ReadonlyArray<EnvironmentThreadShell>,
  environmentId: EnvironmentId,
): BotDigestLinks {
  const threads: Array<BotDigestLinks["threads"][number]> = [];
  for (const { link, label } of item.threads) {
    const refs = threadLinkCandidates(link, environmentId);
    const shell = shells.find((candidate) =>
      refs.some(
        (ref) => ref.threadId === candidate.id && ref.environmentId === candidate.environmentId,
      ),
    );
    // One thread written two ways (v1 and v2, escaped and not) is one chip.
    if (shell === undefined || !threads.some((entry) => entry.shell === shell)) {
      threads.push({ link, label, shell });
    }
  }
  const linked = threads.flatMap(({ shell }) => (shell === undefined ? [] : [shell]));
  const pullRequests: Array<BotPullRequest & { thread: EnvironmentThreadShell | undefined }> = [];
  const listed = (url: string) =>
    pullRequests.some((pullRequest) => samePullRequest(pullRequest.url, url));
  // The pull requests the line names, kept as written so a deep link opens where it points.
  for (const named of item.pullRequests) {
    if (listed(named.url)) continue;
    const same = (pullRequest: BotPullRequest) => samePullRequest(pullRequest.url, named.url);
    const thread = linked.find((shell) => pullRequestsOf(shell).some(same));
    // The matching thread's own link or branch; another thread's copy only when none matches.
    const known =
      thread === undefined
        ? shells.flatMap(pullRequestsOf).find((pr) => same(pr) && pr.snapshot !== null)
        : pullRequestsOf(thread).find(same);
    pullRequests.push({
      url: named.url,
      number: named.number,
      snapshot: known?.snapshot ?? null,
      branch: known?.branch ?? null,
      thread,
    });
  }
  // Then each linked thread's own that the line leaves out.
  for (const shell of linked) {
    const own = botThreadPullRequest(shell);
    if (own !== null && !listed(own.url)) pullRequests.push({ ...own, thread: shell });
  }
  return { threads, pullRequests };
}

/** The thread a line links that waits on the owner's answer to one of its questions. */
export function waitingQuestionThread(links: BotDigestLinks): EnvironmentThreadShell | undefined {
  return links.threads.find((entry) => entry.shell?.hasPendingUserInput)?.shell;
}
