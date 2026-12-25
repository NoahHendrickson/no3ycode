/**
 * Stops a thread's background subagents and leaves its monitors running — see
 * `.fork/customizations.yaml#fork-composer-shell`. Same pending rules as useThreadLifecycle's
 * whole-thread Stop: an accepted stop stays pending while its tasks are listed, up to a retry.
 */
import {
  BACKGROUND_WORK_STOP_RETRY_AFTER_MS,
  type BackgroundWorkStopRequest,
  isBackgroundWorkStopPending,
} from "@t3tools/client-runtime/state/thread-execution";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useState } from "react";

import { toastManager } from "~/components/ui/toast";
import { useDeadlinePassed } from "~/hooks/useDeadline";
import { orchestrationEnvironment } from "~/state/orchestration";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import type {
  ComposerBackgroundWorkItem,
  ComposerSubagentStopTarget,
} from "./composerBackgroundWork.logic";

export function useStopComposerSubagents(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  subagents: ReadonlyArray<ComposerBackgroundWorkItem>,
) {
  const interruptTurn = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  const stopWorkflow = useAtomCommand(orchestrationEnvironment.stopWorkflow, {
    reportFailure: false,
  });
  const [request, setRequest] = useState<BackgroundWorkStopRequest | null>(null);
  const threadKey = `${environmentId}:${threadId}`;
  const stopping = isBackgroundWorkStopPending(
    request,
    threadKey,
    subagents,
    useDeadlinePassed(request?.retryAt ?? null),
  );

  const stop = async (targets: ReadonlyArray<ComposerSubagentStopTarget>) => {
    if (stopping) return;
    const sent: BackgroundWorkStopRequest = {
      threadKey,
      taskIds: subagents.map((item) => item.taskId),
      retryAt: null,
    };
    setRequest(sent);
    const results = await Promise.all(
      targets.map((target) =>
        target.kind === "workflow"
          ? stopWorkflow({ environmentId, input: target.input })
          : interruptTurn({ environmentId, input: target.input }),
      ),
    );
    const failures = results.filter((result) => result._tag === "Failure");
    // Each subagent has one target, in order. Accepted stops hold the square until their tasks
    // leave the list or the retry deadline passes; when none was accepted it frees at once.
    const accepted = sent.taskIds.filter((_, index) => results[index]?._tag === "Success");
    setRequest((current) =>
      current !== sent
        ? current
        : accepted.length === 0
          ? null
          : {
              ...sent,
              taskIds: accepted,
              retryAt: Date.now() + BACKGROUND_WORK_STOP_RETRY_AFTER_MS,
            },
    );
    if (failures.some((failure) => !isAtomCommandInterrupted(failure))) {
      toastManager.add({
        type: "error",
        title: targets.length === 1 ? "Could not stop subagent" : "Could not stop every subagent",
      });
    }
  };

  return { stopping, stop };
}
