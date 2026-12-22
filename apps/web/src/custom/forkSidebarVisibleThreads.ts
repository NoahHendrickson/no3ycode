/**
 * The fork sidebar's roster: its exclusions, then upstream's filterVisibleThreadListThreads (kept
 * out of client-runtime, which mobile-nitro compiles). Exclusions run first so upstream's
 * moved-copy rule sees the final roster: only a listed continuation hides its source.
 */
import { isListedCoordinator } from "@t3tools/client-runtime/fork-coordinator-threads";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";
import {
  filterVisibleThreadListThreads,
  type VisibleThreadListThread,
} from "@t3tools/client-runtime/state/thread-list";

import type { BotShell } from "./bots/botThreads";
import { isBotWorkOffSidebar, isListedBotWork, listedBotKeys } from "./bots/botWorkRoster";
import { isScheduledRunOffSidebar, type ScheduledRunRosterFields } from "./scheduledRunsOffSidebar";

export type ForkSidebarVisibleThread = VisibleThreadListThread &
  ScheduledRunRosterFields & { readonly source: Pick<BotShell, "tags"> };

/**
 * `delegatedUnderParent` holds the tasks linked environments run for a thread
 * the sidebar lists, by thread key; they show under that thread, as subagents do.
 * `listedInMode` keeps the open sidebar mode's threads: Chat's, or Code's.
 * `pinnedProjectWorkLists` is off in the Threads profile, which hides a bot's work even pinned.
 */
export function filterSidebarV2VisibleThreads<T extends ForkSidebarVisibleThread>(
  threads: readonly T[],
  scopedProjectKeys: ReadonlySet<string> | null,
  delegatedUnderParent: ReadonlySet<string>,
  listedInMode: (thread: T) => boolean = () => true,
  isSettled: (thread: T) => boolean = () => false,
  pinnedProjectWorkLists = true,
): T[] {
  const listedBots = listedBotKeys(threads);
  const isOffSidebar = pinnedProjectWorkLists ? isBotWorkOffSidebar : isListedBotWork;
  return filterVisibleThreadListThreads(
    threads.filter(
      (thread) =>
        listedInMode(thread) &&
        // Automation runs live on the Automations page unless pinned.
        !isScheduledRunOffSidebar(thread) &&
        // A sprint lists in its own section, never among the threads.
        !isSprintThread(thread.source) &&
        // Settled coordinators use the ordinary shelf and its Un-settle action.
        (!isListedCoordinator(thread) || isSettled(thread)) &&
        // While its bot lists, a bot's work lists in the bot's Threads panel unless pinned.
        !isOffSidebar(thread, listedBots),
    ),
    { scopedProjectKeys, delegatedUnderParent },
  );
}
