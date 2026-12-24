/**
 * A bot's work in the sidebar — see `.fork/customizations.yaml#fork-bot-work-threads`. A thread a
 * bot launched carries `bot-work:<bot id>` (the server's orchestration-v2/forkBotWork) and lists in
 * the bot's Threads panel instead of the sidebar, unless pinned or its bot no longer lists.
 *
 * No runtime imports from the sidebar here: Sidebar.logic depends on this module.
 */
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import type { ThreadId, EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { botWorkOwnerRef } from "@t3tools/client-runtime/fork-bot-work-roster";

import { isListedSprint } from "./botThreads";

type TaggedShell = { readonly source: Pick<OrchestrationV2ThreadShell, "tags" | "forkWorkOwner"> };

/** The bots the sidebar lists, as `environmentId:threadId`. One pass per roster. */
export function listedBotKeys(
  threads: ReadonlyArray<
    TaggedShell & {
      readonly environmentId: string;
      readonly id: string;
      readonly archivedAt: string | null;
    }
  >,
): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const thread of threads) {
    if (isListedSprint(thread)) {
      keys.add(`${thread.environmentId}:${thread.id}`);
    }
  }
  return keys;
}

/** True for a bot's work, pinned or not, while its bot still lists. */
export function isListedBotWork(
  thread: TaggedShell & { readonly environmentId: string },
  listedBots: ReadonlySet<string>,
): boolean {
  const owner = botWorkOwnerRef(thread);
  return owner !== null && listedBots.has(`${owner.environmentId}:${owner.threadId}`);
}

/** True for a bot's work the owner has not pinned, while its bot still lists. */
export function isBotWorkOffSidebar(
  thread: TaggedShell & {
    readonly environmentId: string;
    readonly pinnedAt?: string | null | undefined;
  },
  listedBots: ReadonlySet<string>,
): boolean {
  return thread.pinnedAt == null && isListedBotWork(thread, listedBots);
}

/** The thread with its bot, if it has one, so a one-thread roster check sees the bot too. */
export function withOwningBot<T extends TaggedShell & { readonly environmentId: string }>(
  thread: T,
  findThread: (key: string) => T | undefined,
): T[] {
  const owner = botWorkOwnerRef(thread);
  const bot = owner === null ? undefined : findThread(`${owner.environmentId}:${owner.threadId}`);
  return bot === undefined ? [thread] : [thread, bot];
}

/** The row an open thread lights: its bot's card, for a bot's work the sidebar leaves out. */
export function botWorkRowRef<
  T extends TaggedShell & {
    readonly environmentId: EnvironmentId;
    readonly id: ThreadId;
    readonly archivedAt: string | null;
    readonly pinnedAt?: string | null | undefined;
  },
>(rowThreadId: ThreadId, environmentId: EnvironmentId, threads: ReadonlyArray<T>) {
  const row = { environmentId, threadId: rowThreadId };
  const thread = threads.find(
    (candidate) => candidate.id === rowThreadId && candidate.environmentId === environmentId,
  );
  if (thread === undefined || thread.pinnedAt != null) return row;
  const owner = botWorkOwnerRef(thread);
  if (owner === null) return row;
  const bot = threads.find(
    (candidate) =>
      candidate.id === owner.threadId &&
      candidate.environmentId === owner.environmentId &&
      isListedSprint(candidate),
  );
  return bot === undefined ? row : owner;
}
