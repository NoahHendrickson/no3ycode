import { resolveActiveThreadRun } from "@t3tools/client-runtime/state/thread-workflows";
import type { MessageId, RunId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2Run } from "@t3tools/contracts/orchestrationV2";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useEffect, useRef } from "react";

import type { ComposerSubmissionIntent } from "~/composer-logic";
import type { ComposerDispatchMode } from "@t3tools/client-runtime/state/composer-dispatch";

interface QueuedEnter extends ScopedThreadRef {
  readonly targetRunId: RunId;
  readonly at: number;
  readonly messageId?: MessageId;
  readonly requested: boolean;
}

export function queueEnterTimestamp(
  event: KeyboardEvent,
  mode: ComposerDispatchMode,
  intent: ComposerSubmissionIntent,
) {
  return mode === "queue" &&
    intent === "foreground" &&
    event.key === "Enter" &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.altKey &&
    !event.repeat
    ? event.timeStamp
    : undefined;
}

export function useDoubleEnterSteer({
  enabled,
  threadRef: { environmentId, threadId },
  runs,
  steerQueuedRun,
}: {
  enabled: boolean;
  threadRef: ScopedThreadRef;
  runs: ReadonlyArray<OrchestrationV2Run>;
  steerQueuedRun: (queuedRunId: RunId, targetRunId: RunId) => void;
}) {
  const active = enabled ? resolveActiveThreadRun({ runs }) : null;
  const targetRunId = active?.status === "running" ? active.id : undefined;
  const pending = useRef<QueuedEnter | null>(null);

  const tryPromote = () => {
    const enter = pending.current;
    if (!enter) return;
    // The composer stays mounted across threads, and run ids are local to an environment.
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
    if (run.status === "queued") steerQueuedRun(run.id, targetRunId);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the server can assign the queued run id after the second press
  useEffect(tryPromote);

  return {
    available: targetRunId !== undefined,
    track(at: number, preparingImages: boolean) {
      if (!targetRunId) return undefined;
      const enter = { at, environmentId, threadId, targetRunId, requested: false };
      // Only a held send needs to recognize a second press before it queues.
      if (preparingImages) pending.current = enter;
      return (messageId: MessageId) => {
        const held = pending.current;
        pending.current = { ...(held?.at === at ? held : enter), messageId };
      };
    },
    steer(at: number, held: boolean) {
      const enter = pending.current;
      if (
        !targetRunId ||
        !enter ||
        (!enter.messageId && !held) ||
        at < enter.at ||
        at - enter.at > 350
      )
        return false;
      pending.current = { ...enter, requested: true };
      tryPromote();
      return true;
    },
  };
}
