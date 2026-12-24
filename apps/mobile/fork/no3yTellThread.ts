/** Sends a thread a message the app writes for its owner, as web's useTellThread does. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { type EnvironmentId, MessageId, type ThreadId } from "@t3tools/contracts/baseSchemas";

import { uuidv4 } from "../src/lib/uuid";
import { appAtomRegistry } from "../src/state/atom-registry";
import { environmentThreadShells, threadEnvironment } from "../src/state/threads";

/** Queues `text` behind whatever the thread is doing, never into it. False when it did not send;
    an archived thread is never told. */
export async function tellNo3yThread(
  thread: { readonly environmentId: EnvironmentId; readonly threadId: ThreadId },
  text: string,
): Promise<boolean> {
  const shell = appAtomRegistry.get(
    environmentThreadShells.threadShellAtom(scopeThreadRef(thread.environmentId, thread.threadId)),
  );
  if (shell === null || shell.archivedAt !== null) return false;
  const result = await runAtomCommand(
    appAtomRegistry,
    threadEnvironment.startTurn,
    {
      environmentId: thread.environmentId,
      input: {
        threadId: thread.threadId,
        message: { messageId: MessageId.make(uuidv4()), role: "user", text, attachments: [] },
        runtimeMode: shell.runtimeMode,
        interactionMode: shell.interactionMode,
        dispatchMode: "queue",
        creationSource: "mobile",
        createdAt: new Date().toISOString(),
      },
    },
    { label: threadEnvironment.startTurn.label, reportFailure: true },
  );
  return result._tag === "Success";
}
