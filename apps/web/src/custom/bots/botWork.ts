/**
 * A bot's work, read from the shells already in memory — see
 * `.fork/customizations.yaml#fork-bot-work-threads`: the threads it launched and its subagents,
 * grouped for its Threads panel, and what of it needs the owner, for its sidebar card.
 */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";

import {
  resolveThreadListStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";

import {
  resolveSidebarV2CardStatus,
  sidebarV2CardTopStatus,
  type SidebarV2CardStatus,
} from "../sidebarV2CardStatus";
import { sidebarV2StatusBucketForKind } from "../sidebarV2StatusGrouping";

import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";

import { isBotThread, isListedSprint } from "./botThreads";
import {
  filterHostChildren,
  groupHostChildren,
  HOST_CHILD_GROUP_LABELS,
  HOST_CHILD_GROUP_ORDER,
  HOST_CHILD_SORT_LABELS,
  HOST_CHILD_SORTS,
  type HostChildFilter,
  type HostChildGroupKey,
  type HostChildSort,
  threadParentOf,
} from "@t3tools/client-runtime/fork-bot-work-roster";

/** Projects share their panel with their work. A coordinator has its own panel only. */
export function botThreadsPanelBotId(
  thread: Pick<EnvironmentThreadShell, "id" | "source" | "lineage" | "environmentId">,
  parent: Pick<EnvironmentThreadShell, "id" | "source" | "archivedAt" | "environmentId"> | null,
) {
  if (isSprintThread(thread.source) || isForkCoordinatorThread(thread.source)) return thread.id;
  const owner = threadParentOf(thread);
  return parent !== null &&
    parent.id === owner?.threadId &&
    parent.environmentId === owner.environmentId &&
    isListedSprint(parent)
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

function attentionStatus(status: ThreadListStatus): BotWorkAttention["status"] | null {
  switch (status) {
    case "approval":
      return "approval";
    case "input":
    case "action":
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
    its Threads panel, pinned or not, is running. `machine`: where its running threads are, its
    own machine first; null while only its own turn runs. */
export interface BotWork {
  readonly attention: BotWorkAttention | null;
  readonly working: boolean;
  readonly machine: EnvironmentId | null;
}

/** Running now, waiting on a thread included and a guest's message ignored: the window
    title's rule for "working". */
function isRunning(thread: EnvironmentThreadShell): boolean {
  switch (resolveThreadListStatus({ ...thread, pendingGuestMessageCount: 0 })) {
    case "preparing":
    case "working":
      return true;
    case "waiting":
      return thread.runtime?.status === "running";
    default:
      return false;
  }
}

/** The usual cards, one per machine, shared so a memoized bot row keeps its props from one pass
    to the next. */
const BOT_WORKING = new Map<EnvironmentId | null, BotWork>();
function botWorking(machine: EnvironmentId | null): BotWork {
  const shared = BOT_WORKING.get(machine) ?? { attention: null, working: true, machine };
  BOT_WORKING.set(machine, shared);
  return shared;
}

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
    const parent = threadParentOf(thread);
    const bot = isBotThread(thread.source)
      ? { environmentId: thread.environmentId, threadId: thread.id }
      : parent;
    if (bot !== null && isRunning(thread)) {
      const key = `${bot.environmentId}:${bot.threadId}`;
      const previous = byBot.get(key);
      const known = previous?.machine ?? null;
      const runsForBot = !isBotThread(thread.source);
      const machine =
        runsForBot && (known === null || thread.environmentId === bot.environmentId)
          ? thread.environmentId
          : known;
      if (previous === undefined || previous.attention === null)
        byBot.set(key, botWorking(machine));
      else if (!previous.working || previous.machine !== machine) {
        byBot.set(key, { ...previous, working: true, machine });
      }
    }
    // A subagent inherits its parent's bot tag, but the panel files it under that parent.
    if (parent?.kind !== "bot" || thread.pinnedAt !== null) continue;
    const owner = parent.threadId;
    const status = attentionStatus(resolveThreadListStatus(thread));
    if (status === null) continue;
    if (status === "failed" && (thread.settledOverride === "settled" || !failureUnread(thread))) {
      continue;
    }
    const key = `${parent.environmentId}:${owner}`;
    const previous = byBot.get(key);
    const attention = previous?.attention ?? null;
    byBot.set(key, {
      working: previous?.working ?? false,
      machine: previous?.machine ?? null,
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

/** Every section the panel can show, in its order, for the filter menu. */
export const BOT_WORK_GROUPS: ReadonlyArray<{
  readonly key: BotWorkGroupKey;
  readonly label: string;
}> = HOST_CHILD_GROUP_ORDER.map((key) => ({ key, label: HOST_CHILD_GROUP_LABELS[key] }));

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
        status: card.status,
      };
    },
  }).map((group) => ({ ...group, label: HOST_CHILD_GROUP_LABELS[group.key] }));
}
