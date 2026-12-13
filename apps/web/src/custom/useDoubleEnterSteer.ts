import { resolveActiveThreadRun } from "@t3tools/client-runtime/state/thread-workflows";
import type { MessageId, OrchestrationV2Run, RunId, ScopedThreadRef } from "@t3tools/contracts";
import { useLayoutEffect, useRef } from "react";

import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

interface QueuedEnter extends ScopedThreadRef {
  readonly targetRunId: RunId;
  readonly at: number;
  messageId?: MessageId;
  requested: boolean;
}

export function useDoubleEnterSteer(
  { environmentId, threadId }: ScopedThreadRef,
  enabled: boolean,
  runs: ReadonlyArray<OrchestrationV2Run>,
) {
  const active = enabled ? resolveActiveThreadRun({ runs }) : null;
  const targetRunId = active?.status === "running" ? active.id : undefined;
  const pending = useRef<QueuedEnter | null>(null);
  const promote = useOrchestrationCommand(threadEnvironment.promoteQueuedRun);

  const tryPromote = () => {
    const enter = pending.current;
    if (!enter) return;
    if (
      enter.environmentId !== environmentId ||
      enter.threadId !== threadId ||
      enter.targetRunId !== targetRunId
    ) {
      pending.current = null;
      return;
    }
    if (!enter.requested || !enter.messageId) return;
    const run = runs.find((item) => item.userMessageId === enter.messageId);
    if (!run) return;
    pending.current = null;
    if (run.status !== "queued" || run.freshContext) return;
    void promote({ environmentId, input: { threadId, queuedRunId: run.id, targetRunId } });
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the second Enter can arrive before the server assigns the queued run id
  useLayoutEffect(tryPromote, [tryPromote]);

  return {
    available: targetRunId !== undefined,
    track(at: number) {
      if (!targetRunId) return undefined;
      // A send held for image compression can receive both presses before it has an id.
      const enter: QueuedEnter = { at, environmentId, threadId, targetRunId, requested: false };
      pending.current = enter;
      return (id: MessageId) => {
        enter.messageId = id;
      };
    },
    steer(at: number) {
      const enter = pending.current;
      if (!enter || enter.requested || at < enter.at || at - enter.at > 350) return false;
      enter.requested = true;
      tryPromote();
      return true;
    },
  };
}
