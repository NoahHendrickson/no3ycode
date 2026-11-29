/**
 * Whose work a thread is — see `.fork/customizations.yaml#fork-bot-work-threads`. A thread a bot
 * launched carries `bot-work:<bot id>` (the server's orchestration-v2/forkBotWork). Shared by the
 * Mac (custom/bots/botWorkRoster) and iOS.
 */
import { type OrchestrationV2ThreadShell, ThreadId } from "@t3tools/contracts";
import { forkBotWorkOwner } from "@t3tools/shared/forkBotTags";

import type { EnvironmentThreadShell } from "./state/models.ts";

/** The id of the bot a thread works for, or null for every other thread. */
export function botWorkOwnerId(shell: Pick<OrchestrationV2ThreadShell, "tags">): ThreadId | null {
  const owner = forkBotWorkOwner(shell.tags);
  return owner === null ? null : ThreadId.make(owner);
}

/** The thread a thread belongs under: a subagent's parent, else the bot a bot's work names. The
    one answer for the header's back link and for whose Threads panel a thread shows. */
export function threadParentOf(
  thread: Pick<EnvironmentThreadShell, "lineage"> & {
    readonly source: Pick<EnvironmentThreadShell["source"], "tags">;
  },
): { readonly threadId: ThreadId; readonly kind: "subagent" | "bot" } | null {
  const { lineage } = thread;
  if (lineage.relationshipToParent === "subagent" && lineage.parentThreadId !== null) {
    return { threadId: lineage.parentThreadId, kind: "subagent" };
  }
  const bot = botWorkOwnerId(thread.source);
  return bot === null ? null : { threadId: bot, kind: "bot" };
}
