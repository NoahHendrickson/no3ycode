/**
 * A bot's work, read from the shells already in memory — see
 * `.fork/customizations.yaml#fork-bot-work-threads`: the threads it launched and its subagents,
 * grouped for its Threads panel, and what of it needs the owner, for its sidebar card.
 */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";

import { resolveSidebarThreadStatus, type SidebarThreadStatus } from "~/components/Sidebar.logic";

import {
  resolveSidebarV2CardStatus,
  sidebarV2CardTopStatus,
  type SidebarV2CardStatus,
} from "../sidebarV2CardStatus";
import {
  SIDEBAR_V2_STATUS_SECTION_LABELS,
  sidebarV2StatusBucketForKind,
} from "../sidebarV2StatusGrouping";

import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";

import { isBotThread, isListedSprint } from "./botThreads";
import {
  filterHostChildren,
  groupHostChildren,
  HOST_CHILD_GROUP_ORDER,
  HOST_CHILD_SORT_LABELS,
  HOST_CHILD_SORTS,
  type HostChildFilter,
  type HostChildGroupKey,
  type HostChildSort,
  threadParentOf,
} from "@t3tools/client-runtime/fork-bot-work-roster";
import {
  THREAD_PULL_REQUEST_STAGE_LABELS,
  threadRowLiveState,
  threadRowTurnOf,
} from "@t3tools/client-runtime/fork-thread-row-live-state";

/** Whose Threads panel a thread shows: a sprint or a coordinator (fork-coordinator-threads) its
    own, their work (a launched thread, or a subagent) theirs, and nothing for any other thread. */
export function botThreadsPanelBotId(
  thread: Pick<EnvironmentThreadShell, "id" | "source" | "lineage">,
  parent: Pick<EnvironmentThreadShell, "id" | "source" | "archivedAt"> | null,
) {
  if (isSprintThread(thread.source) || isForkCoordinatorThread(thread.source)) return thread.id;
  return parent !== null &&
    parent.id === threadParentOf(thread)?.threadId &&
    (isListedSprint(parent) ||
      (isForkCoordinatorThread(parent.source) && parent.archivedAt === null))
    ? parent.id
    : null;
}

/** The part of a bot's hidden work that needs its owner, the most pressing kind first. */
export interface BotWorkAttention {
  readonly status: "approval" | "input" | "failed";
  readonly count: number;
}

const ATTENTION_RANK: Record<BotWorkAttention["status"], number> = {
  approval: 0,
  input: 1,
  failed: 2,
};

function attentionStatus(status: SidebarThreadStatus): BotWorkAttention["status"] | null {
  switch (status) {
    case "approval":
      return "approval";
    case "input":
    case "request":
      return "input";
    case "failed":
      return "failed";
    default:
      return null;
  }
}

/** A failure the owner has opened since is read: it stops holding the bot's card. */
function failureUnread(thread: EnvironmentThreadShell): boolean {
  if (!thread.lastVisitedAt) return true;
  const failedAt = Date.parse(thread.latestRun?.completedAt ?? thread.updatedAt);
  const visitedAt = Date.parse(thread.lastVisitedAt);
  return Number.isNaN(failedAt) || Number.isNaN(visitedAt) || failedAt > visitedAt;
}

/** What a bot's work says on its card. `attention`: its unpinned launched threads that need
    the owner (a pinned one shows on its own card). `working`: the bot's own turn, or anything in
    its Threads panel, pinned or not, is running. */
export interface BotWork {
  readonly attention: BotWorkAttention | null;
  readonly working: boolean;
}

/** Running now, waiting on a thread included and a guest's message ignored: the window
    title's rule for "working". */
function isRunning(thread: EnvironmentThreadShell): boolean {
  switch (resolveSidebarThreadStatus({ ...thread, pendingGuestMessageCount: 0 })) {
    case "preparing":
    case "working":
      return true;
    case "waiting":
      return thread.runtime?.status === "running";
    default:
      return false;
  }
}

/** The usual card, shared so a memoized bot row keeps its props from one pass to the next. */
const BOT_WORKING: BotWork = { attention: null, working: true };

/** Per bot (`environmentId:threadId`), its work in one pass. Archived threads are put away, and
    so are settled ones unless they ask for the owner again; a failure counts until the owner has
    opened it. */
export function botWorkByBot(
  threads: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyMap<string, BotWork> {
  const byBot = new Map<string, BotWork>();
  for (const thread of threads) {
    if (thread.archivedAt !== null) continue;
    // Who the thread would count for first: the status read is the costly part, and most
    // threads are neither a bot nor anyone's subagent.
    const botId = isBotThread(thread.source) ? thread.id : threadParentOf(thread)?.threadId;
    if (botId !== undefined && isRunning(thread)) {
      const key = `${thread.environmentId}:${botId}`;
      const previous = byBot.get(key);
      if (previous === undefined) byBot.set(key, BOT_WORKING);
      else if (!previous.working) byBot.set(key, { ...previous, working: true });
    }
    // A subagent inherits its parent's bot tag, but the panel files it under that parent.
    const parent = threadParentOf(thread);
    if (parent?.kind !== "bot" || thread.pinnedAt !== null) continue;
    const owner = parent.threadId;
    const status = attentionStatus(resolveSidebarThreadStatus(thread));
    if (status === null) continue;
    if (status === "failed" && (thread.settledOverride === "settled" || !failureUnread(thread))) {
      continue;
    }
    const key = `${thread.environmentId}:${owner}`;
    const previous = byBot.get(key);
    const attention = previous?.attention ?? null;
    byBot.set(key, {
      working: previous?.working ?? false,
      attention: {
        status:
          attention === null || ATTENTION_RANK[status] < ATTENTION_RANK[attention.status]
            ? status
            : attention.status,
        count: (attention?.count ?? 0) + 1,
      },
    });
  }
  return byBot;
}

/** A bot card's status with its work's, over the bot's own idle or waiting state only: what
    needs the owner first, then working, unless an unread report or a wake is news to keep. */
export function withBotWorkAttention(
  card: SidebarV2CardStatus,
  work: BotWork | null | undefined,
): SidebarV2CardStatus & { readonly botWork: BotWorkAttention | null } {
  const attention = work?.attention ?? null;
  const status =
    attention?.status ??
    (work?.working === true && card.kind !== "done" && card.kind !== "woke" ? "working" : null);
  if (status === null || (card.status !== "ready" && card.status !== "waiting")) {
    return { ...card, botWork: null };
  }
  return {
    ...card,
    status,
    kind: status,
    topStatus: sidebarV2CardTopStatus(status, { goalActive: false }),
    botWork: attention,
  };
}

/** A bot card's status line for its work. */
export function botWorkStatusText(attention: BotWorkAttention): string {
  if (attention.count > 1) return `${attention.count} threads need you`;
  switch (attention.status) {
    case "approval":
      return "A thread needs your approval";
    case "input":
      return "A thread is waiting for your reply";
    case "failed":
      return "A thread failed";
  }
}

export type BotWorkGroupKey = HostChildGroupKey;

/** A section's name: the sidebar's, and Ready to merge as the ready card says it. */
function botWorkGroupLabel(key: BotWorkGroupKey): string {
  return key === "ready"
    ? THREAD_PULL_REQUEST_STAGE_LABELS.ready
    : SIDEBAR_V2_STATUS_SECTION_LABELS[key];
}

/** Every section the panel can show, in its order, for the filter menu. */
export const BOT_WORK_GROUPS: ReadonlyArray<{
  readonly key: BotWorkGroupKey;
  readonly label: string;
}> = HOST_CHILD_GROUP_ORDER.map((key) => ({ key, label: botWorkGroupLabel(key) }));

export interface BotWorkRow {
  readonly thread: EnvironmentThreadShell;
  readonly card: SidebarV2CardStatus;
}

export interface BotWorkGroup {
  readonly key: BotWorkGroupKey;
  readonly label: string;
  readonly rows: ReadonlyArray<BotWorkRow>;
}

/** How the rows inside each section are ordered. */
export type BotWorkSort = HostChildSort;

export const BOT_WORK_SORTS = HOST_CHILD_SORTS;

export const BOT_WORK_SORT_LABELS = HOST_CHILD_SORT_LABELS;

/** What the Threads panel is narrowed to; an empty set or query narrows nothing. */
export type BotWorkFilter = HostChildFilter;

/** The sections and rows a filter keeps (client-runtime filterHostChildren). */
export function filterBotWork(
  groups: ReadonlyArray<BotWorkGroup>,
  filter: BotWorkFilter,
): ReadonlyArray<BotWorkGroup> {
  return filterHostChildren(groups, filter);
}

/** A bot's work in the sidebar's status sections, what needs the owner first, ordered by `sort`
    in each; empty sections are left out (client-runtime groupHostChildren). Read state is the
    sidebar's (`lastVisitedAt`). */
export function groupBotWork(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  bot: { readonly environmentId: string; readonly threadId: string },
  lastVisitedAt: (thread: EnvironmentThreadShell) => string | undefined,
  sort: BotWorkSort = "activity",
): ReadonlyArray<BotWorkGroup> {
  return groupHostChildren(threads, bot, {
    sort,
    classify: (thread) => {
      const card = resolveSidebarV2CardStatus(thread, {
        lastVisitedAt: lastVisitedAt(thread),
        wokeAt: null,
      });
      return {
        row: { thread, card },
        kind: card.kind,
        bucket: sidebarV2StatusBucketForKind(card.kind),
        ready: threadRowLiveState(thread, threadRowTurnOf(card.status)).ready !== null,
      };
    },
  }).map((group) => ({ ...group, label: botWorkGroupLabel(group.key) }));
}
