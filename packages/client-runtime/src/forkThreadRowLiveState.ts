/**
 * A thread row's live read of its thread: its background work and where its pull request stands —
 * see `.fork/customizations.yaml#fork-thread-launch-cards`. Shared by the Mac (launch rows, the
 * sprint and coordinator Threads panels) and iOS.
 */
import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts/orchestrationV2";
import type {
  ThreadPullRequestLink,
  ThreadPullRequestSnapshot,
} from "@t3tools/contracts/threadPullRequest";
import type { VcsStatusResult } from "@t3tools/contracts/git";
import { isPullRequestWatchTask } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";

import { backgroundWork } from "./forkBackgroundWork.ts";
import { resolveThreadOwnedCurrentPullRequestLink } from "./forkOwnedPullRequests.ts";
import type { ThreadPullRequestBadge } from "./threadPullRequests.ts";

export type PullRequestChipState = ThreadPullRequestBadge["state"];

/** One PR's chip state: a draft while open and a draft, else its own state. */
export function pullRequestChipStateOf(
  pr: Pick<NonNullable<VcsStatusResult["pr"]>, "state" | "isDraft"> | null,
): PullRequestChipState | undefined {
  if (!pr) return undefined;
  return pr.state === "open" && pr.isDraft === true ? "draft" : pr.state;
}

/** Where a pull request stands, as the next thing it waits on. */
export type ThreadPullRequestStage =
  | "draft"
  | "checks-failing"
  | "checks-running"
  | "ready"
  | "merged"
  | "closed";

export const THREAD_PULL_REQUEST_STAGE_LABELS: Record<ThreadPullRequestStage, string> = {
  draft: "Draft",
  "checks-failing": "Checks failing",
  "checks-running": "Checks running",
  ready: "Ready to merge",
  merged: "Merged",
  closed: "Closed",
};

/** The PR chip's state (open, draft, merged, closed), with an open PR's checks read as the next
    step reads them; null while open with nothing to report or nothing synced yet. */
export function threadPullRequestStage(
  snapshot: ThreadPullRequestSnapshot | null | undefined,
): ThreadPullRequestStage | null {
  if (snapshot == null) return null;
  const state = pullRequestChipStateOf(snapshot);
  if (state !== "open") return state ?? null;
  if (snapshot.checksState === "failing") return "checks-failing";
  if (snapshot.checksState === "pending") return "checks-running";
  return snapshot.checksState === "passing" &&
    snapshot.mergeability === "mergeable" &&
    snapshot.reviewDecision !== "changes-requested"
    ? "ready"
    : null;
}

/** A PR link the host has synced. */
export type SyncedPullRequestLink = ThreadPullRequestLink & {
  readonly snapshot: ThreadPullRequestSnapshot;
};

function isSynced(link: ThreadPullRequestLink | null): link is SyncedPullRequestLink {
  return link?.snapshot != null;
}

/** What a row's status says about its thread's turn, mapped by each client from its own status:
    `settled`, the turn finished; `waiting`, it waits (on its PR, or on a thread wait). */
export interface ThreadRowTurn {
  readonly settled: boolean;
  readonly waiting: boolean;
}

/** A client's thread status (the sidebar's, the same on iOS) as the row's turn. */
export function threadRowTurnOf(status: "ready" | "waiting" | (string & {}) | null): ThreadRowTurn {
  return { settled: status === "ready", waiting: status === "waiting" };
}

/** A row's live read of its thread: its background work, `ready`, its current PR once that
    reads "Ready to merge" and nothing that can change it runs (the one place that decides it; a PR
    watch or a dev server left up never holds it back), and `open`, its current PR while open;
    both among the PRs it owns. Settled and archived threads offer no merge. */
export function threadRowLiveState(
  thread: {
    readonly pullRequests: ReadonlyArray<ThreadPullRequestLink>;
    readonly branch: string | null;
    readonly pendingBackgroundTasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>;
    readonly runtime: { readonly status: string } | null;
    readonly archivedAt?: string | null;
    readonly settledOverride?: "settled" | "active" | null;
  } | null,
  turn: ThreadRowTurn,
): {
  readonly activity: string | null;
  readonly ready: SyncedPullRequestLink | null;
  readonly open: SyncedPullRequestLink | null;
  /** Its turn has settled or parked on its PR, and no background work that could change the PR runs. */
  readonly idle: boolean;
} {
  if (thread === null) return { activity: null, ready: null, open: null, idle: false };
  if (thread.archivedAt != null) {
    return { activity: "Archived", ready: null, open: null, idle: false };
  }
  const { activity, busy } = backgroundWork(
    thread.pendingBackgroundTasks.filter((task) => !isPullRequestWatchTask(task)),
  );
  // "waiting" is also a turn blocked on a thread wait; only a parked runtime waits on its PR.
  const parked = turn.waiting && thread.runtime?.status === "idle";
  const idle = (turn.settled || parked) && !busy;
  // A previously shown card can stay up through `open` alone, even after `ready` clears.
  const current =
    thread.settledOverride === "settled" ? null : resolveThreadOwnedCurrentPullRequestLink(thread);
  return {
    activity,
    idle,
    ready:
      idle && isSynced(current) && threadPullRequestStage(current.snapshot) === "ready"
        ? current
        : null,
    open: isSynced(current) && pullRequestChipStateOf(current.snapshot) === "open" ? current : null,
  };
}

/** The PR a launch row's ready-to-merge card holds: the current PR once it read ready, and from
    then on for as long as it stays open, so the card never shows and then goes. `seen` keeps the
    PRs that have read ready across remounts. */
export function readyCardLink<Link extends ThreadPullRequestLink>(
  live: {
    readonly ready: Link | null;
    readonly open: Link | null;
  },
  seen: Set<string>,
): Link | null {
  if (live.ready !== null) seen.add(live.ready.url);
  return shownReadyCardLink(live, seen);
}

/** readyCardLink without recording the PR as shown, for a derive that must not write. */
export function shownReadyCardLink<Link extends ThreadPullRequestLink>(
  live: {
    readonly ready: Link | null;
    readonly open: Link | null;
  },
  seen: ReadonlySet<string>,
): Link | null {
  if (live.ready !== null) return live.ready;
  return live.open !== null && seen.has(live.open.url) ? live.open : null;
}

/** The thread's current PR, among those it owns, once it has merged: a merge strip stands in for
    the thread's row while this holds. A PR it only watches is never its merge. */
export function threadRowMergedPullRequest(thread: {
  readonly pullRequests: ReadonlyArray<ThreadPullRequestLink>;
  readonly branch: string | null;
}): SyncedPullRequestLink | null {
  const current = resolveThreadOwnedCurrentPullRequestLink(thread);
  return isSynced(current) && current.snapshot.state === "merged" ? current : null;
}
