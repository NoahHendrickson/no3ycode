/**
 * A sprint's Pull requests tab — see `.fork/customizations.yaml#fork-sprints`. Every pull request
 * of the threads the sprint started (the ones its Threads tab lists), what needs the owner first.
 * Shared by the Mac (custom/sprints/SprintPullRequests) and iOS.
 */
import type { ThreadPullRequestSnapshot } from "@t3tools/contracts/threadPullRequest";
import { visibleThreadPullRequests } from "@t3tools/shared/threadPullRequests";

import { threadWatchesUntilMerge } from "./forkOwnedPullRequests.ts";
import { isHostChild } from "./forkBotWorkRoster.ts";
import { type ThreadPullRequestStage, threadPullRequestStage } from "./forkThreadRowLiveState.ts";
import { sourceControlClients } from "./sourceControlClients.ts";
import type { EnvironmentThreadShell } from "./state/models.ts";

export interface SprintPullRequest {
  readonly number: number;
  readonly url: string;
  readonly title: string | null;
  readonly snapshot: ThreadPullRequestSnapshot | null;
  readonly watchingUntilMerge?: boolean;
  readonly stage: ThreadPullRequestStage | null;
  readonly thread: EnvironmentThreadShell;
}

/** Failing checks and merge-ready PRs ask the owner something; finished ones sink. */
const STAGE_ORDER: ReadonlyArray<ThreadPullRequestStage | null> = [
  "checks-failing",
  "ready",
  "checks-running",
  null,
  "draft",
  "merged",
  "closed",
];

/** A thread's pull requests: its links, then the one attached to it or found on its branch (which
    the composer's chip shows, and the links can lack). */
function threadPullRequests(thread: EnvironmentThreadShell): ReadonlyArray<SprintPullRequest> {
  const links = visibleThreadPullRequests(thread.pullRequests).map((link) => ({
    number: link.number,
    url: link.url,
    title: link.snapshot?.title ?? null,
    snapshot: link.snapshot ?? null,
    stage: threadPullRequestStage(link.snapshot),
    watchingUntilMerge: threadWatchesUntilMerge(thread, link),
    thread,
  }));
  const attached = [thread.linkedPullRequest, thread.branchPullRequest].flatMap((pr) =>
    pr == null
      ? []
      : [{ number: pr.number, url: pr.url, title: null, snapshot: null, stage: null, thread }],
  );
  return [...links, ...attached];
}

/** One pull request however its URL is written; a URL no host parses matches only itself. Numbers
    first: comparing URLs parses both, and a long list compares every pair. */
const samePullRequest = (a: SprintPullRequest, b: SprintPullRequest) =>
  a.number === b.number &&
  (a.url === b.url || sourceControlClients.isSameChangeRequest(a.url, b.url));

export function sprintPullRequests(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  sprint: { readonly environmentId: string; readonly threadId: string },
): ReadonlyArray<SprintPullRequest> {
  const rows: SprintPullRequest[] = [];
  const work = threads
    .filter((thread) => isHostChild(thread, sprint))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  for (const thread of work) {
    for (const pr of threadPullRequests(thread)) {
      const index = rows.findIndex((known) => samePullRequest(known, pr));
      if (index === -1) {
        rows.push(pr);
        continue;
      }
      // Keep the newest thread as the destination even when another child owns the watch.
      const known = rows[index]!;
      rows[index] = {
        ...known,
        ...(known.snapshot === null && { snapshot: pr.snapshot, title: pr.title, stage: pr.stage }),
        ...(pr.watchingUntilMerge && { watchingUntilMerge: true }),
      };
    }
  }
  // A stable sort keeps the newest thread's first within a stage.
  return rows.sort(
    (left, right) => STAGE_ORDER.indexOf(left.stage) - STAGE_ORDER.indexOf(right.stage),
  );
}
