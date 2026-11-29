/**
 * A sprint's Pull requests tab — see `.fork/customizations.yaml#fork-sprints`. Every pull request
 * of the threads the sprint started (the ones its Threads tab lists), what needs the owner first.
 */
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ThreadPullRequestSnapshot } from "@t3tools/contracts";
import { visibleThreadPullRequests } from "@t3tools/shared/threadPullRequests";

import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import {
  type ThreadPullRequestStage,
  threadPullRequestStage,
} from "@t3tools/client-runtime/fork-thread-row-live-state";

export interface SprintPullRequest {
  readonly number: number;
  readonly url: string;
  readonly title: string | null;
  readonly snapshot: ThreadPullRequestSnapshot | null;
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
    thread,
  }));
  const attached = [thread.linkedPullRequest, thread.branchPullRequest].flatMap((pr) =>
    pr == null
      ? []
      : [{ number: pr.number, url: pr.url, title: null, snapshot: null, stage: null, thread }],
  );
  return [...links, ...attached];
}

/** One pull request however its URL is written; a URL no host parses matches only itself. */
const samePullRequest = (a: string, b: string) =>
  a === b || sourceControlClients.isSameChangeRequest(a, b);

export function sprintPullRequests(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  sprint: { readonly environmentId: string; readonly threadId: string },
): ReadonlyArray<SprintPullRequest> {
  const rows: SprintPullRequest[] = [];
  const work = threads
    .filter(
      (thread) =>
        thread.environmentId === sprint.environmentId &&
        thread.archivedAt === null &&
        threadParentOf(thread)?.threadId === sprint.threadId,
    )
    .toSorted((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  for (const thread of work) {
    for (const pr of threadPullRequests(thread)) {
      if (!rows.some((known) => samePullRequest(known.url, pr.url))) rows.push(pr);
    }
  }
  // A stable sort keeps the newest thread's first within a stage.
  return rows.toSorted(
    (left, right) => STAGE_ORDER.indexOf(left.stage) - STAGE_ORDER.indexOf(right.stage),
  );
}
