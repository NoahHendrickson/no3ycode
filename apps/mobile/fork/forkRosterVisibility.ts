/** Mobile copy of web's roster visibility predicates — guarded for parity in `no3yMobileRedesign.test.ts`. */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isShownUnderParent } from "@t3tools/client-runtime/state/threads";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { forkWorkOwnerRef, isForkSprintThread } from "@t3tools/shared/forkBotTags";

/** Optional so roster callers that never carry a shell still type-check. */
export interface ScheduledRunRosterFields {
  readonly pinnedAt?: string | null | undefined;
  readonly source?: Pick<OrchestrationV2ThreadShell, "scheduledTaskId"> | undefined;
}

/** True for a thread an automation launched that the user has not pinned. */
export function isScheduledRunOffSidebar(thread: ScheduledRunRosterFields): boolean {
  return thread.source?.scheduledTaskId !== undefined && thread.pinnedAt == null;
}

export interface BotRosterThreadFields {
  readonly environmentId: string;
  readonly id: string;
  readonly archivedAt: string | null;
  readonly pinnedAt?: string | null | undefined;
  readonly source?: Pick<OrchestrationV2ThreadShell, "tags" | "forkWorkOwner"> | undefined;
}

/** Live, unarchived sprints keyed as `environmentId:threadId`. A thread tagged `bot` alone (a
    Petal from before they were removed) is an ordinary thread, as on web. */
export function listedBotKeys(threads: ReadonlyArray<BotRosterThreadFields>): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const thread of threads) {
    if (thread.archivedAt === null && isForkSprintThread(thread.source?.tags)) {
      keys.add(`${thread.environmentId}:${thread.id}`);
    }
  }
  return keys;
}

/** True for a sprint's work, pinned or not, while its sprint is live and unarchived. */
function isListedBotWork(
  thread: Pick<BotRosterThreadFields, "environmentId" | "source">,
  listedBots: ReadonlySet<string>,
): boolean {
  const owner = forkWorkOwnerRef(thread.source ?? {}, thread.environmentId);
  return owner !== null && listedBots.has(`${owner.environmentId}:${owner.threadId}`);
}

/** True for a sprint's work the owner has not pinned, while its sprint is live and unarchived. */
export function isBotWorkOffSidebar(
  thread: Pick<BotRosterThreadFields, "environmentId" | "pinnedAt" | "source">,
  listedBots: ReadonlySet<string>,
): boolean {
  return thread.pinnedAt == null && isListedBotWork(thread, listedBots);
}

export interface ForkRosterThread extends ScheduledRunRosterFields, BotRosterThreadFields {
  readonly lineage: EnvironmentThreadShell["lineage"];
  readonly source?:
    | Pick<OrchestrationV2ThreadShell, "scheduledTaskId" | "tags" | "forkWorkOwner">
    | undefined;
}

/** Excludes archived, subagent/delegated, unpinned automation-run, sprint, and live sprint-work
    threads. `pinnedProjectWorkLists` is off on the Threads tab, which hides a sprint's work even
    pinned, as the Mac's Threads profile does. */
export function filterForkRosterVisibleThreads<T extends ForkRosterThread>(
  threads: readonly T[],
  options?: {
    readonly delegatedUnderParent?: ReadonlySet<string>;
    readonly pinnedProjectWorkLists?: boolean;
  },
): T[] {
  const delegatedUnderParent = options?.delegatedUnderParent ?? new Set<string>();
  const listedBots = listedBotKeys(threads);
  const isOffSidebar =
    options?.pinnedProjectWorkLists === false ? isListedBotWork : isBotWorkOffSidebar;
  return threads.filter(
    (thread) =>
      thread.archivedAt === null &&
      !isShownUnderParent(
        {
          environmentId: EnvironmentId.make(thread.environmentId),
          threadId: ThreadId.make(thread.id),
        },
        thread.lineage,
        delegatedUnderParent,
      ) &&
      !isScheduledRunOffSidebar(thread) &&
      !listedBots.has(`${thread.environmentId}:${thread.id}`) &&
      !isOffSidebar(thread, listedBots),
  );
}
