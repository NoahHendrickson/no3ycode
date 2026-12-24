/** Telling a thread something as its owner — see `.fork/customizations.yaml#fork-thread-launch-cards`
    and `#fork-coordinator-threads`. */
import type { MessageId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { newMessageId } from "~/lib/utils";
import { readThreadShell } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

/** Queues `text` as the owner's message to the thread, behind whatever it is doing; false when it
    was not sent (the thread is gone or archived, or the command failed). */
export function useTellThread(): (
  threadRef: ScopedThreadRef,
  text: string,
  messageId?: MessageId,
) => Promise<boolean> {
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn);
  return async (threadRef, text, messageId = newMessageId()) => {
    const thread = readThreadShell(threadRef);
    if (thread === null || thread.archivedAt !== null) return false;
    const result = await startTurn({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        message: { messageId, role: "user", text, attachments: [] },
        runtimeMode: thread.runtimeMode,
        interactionMode: thread.interactionMode,
        // Behind whatever the thread is doing, never into it.
        dispatchMode: "queue",
        createdAt: new Date().toISOString(),
      },
    });
    return result._tag === "Success";
  };
}
