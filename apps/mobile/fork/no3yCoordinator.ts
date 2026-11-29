/**
 * Coordinators on the phone — see `.fork/customizations.yaml#fork-coordinator-threads`. The
 * thread ⋯ menu's "Make coordinator" / "Stop coordinating". The New agent draft's Coordinator
 * pill is no3yCoordinatorDraft; the outbox delivers its first send as the rules, the tag, then
 * the task (threadOutboxDelivery `sendQueuedCreation`), as web's draft toggle does.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  parseScopedThreadKey,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import {
  COORDINATOR_MENU_ID,
  COORDINATOR_START_MESSAGE,
  COORDINATOR_STOP_MESSAGE,
  COORDINATOR_SWITCH_LABELS,
  coordinatorSwitchOf,
  switchCoordinator,
} from "@t3tools/client-runtime/fork-coordinator-threads";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  MessageId,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import { FORK_COORDINATOR_TAG, isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";
import { Atom } from "effect/reactivity";

import type { AppBarMenuItem } from "../src/components/ui/AppBar.types";
import { uuidv4 } from "../src/lib/uuid";
import { appAtomRegistry } from "../src/state/atom-registry";
import { readEnvironmentScope, useEnvironmentScope } from "../src/state/session";
import { environmentThreadShells, threadEnvironment } from "../src/state/threads";

type CoordinatorThread = {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
};

/** Flips the thread's coordinating: tags or untags it, then queues the rules (or their end)
    behind whatever it is doing; the tag goes back if that message fails. */
export async function toggleNo3yCoordinator(thread: CoordinatorThread): Promise<void> {
  const shell = appAtomRegistry.get(
    environmentThreadShells.threadShellAtom(scopeThreadRef(thread.environmentId, thread.threadId)),
  );
  if (shell === null) return;
  const on = !isForkCoordinatorThread(shell.source);
  await switchCoordinator(on, {
    setTag: (tagged) =>
      runAtomCommand(
        appAtomRegistry,
        threadEnvironment.setTag,
        {
          environmentId: thread.environmentId,
          input: { threadId: thread.threadId, tag: FORK_COORDINATOR_TAG, tagged },
        },
        { label: threadEnvironment.setTag.label, reportFailure: true },
      ),
    tell: async () => {
      // As web's useTellThread: an archived thread is never told, so its tag goes back.
      if (shell.archivedAt !== null) return false;
      const result = await runAtomCommand(
        appAtomRegistry,
        threadEnvironment.startTurn,
        {
          environmentId: thread.environmentId,
          input: {
            threadId: thread.threadId,
            message: {
              messageId: MessageId.make(uuidv4()),
              role: "user",
              text: on ? COORDINATOR_START_MESSAGE : COORDINATOR_STOP_MESSAGE,
              attachments: [],
            },
            runtimeMode: shell.runtimeMode,
            interactionMode: shell.interactionMode,
            // Behind whatever the thread is doing, never into it.
            dispatchMode: "queue",
            createdAt: new Date().toISOString(),
          },
        },
        { label: threadEnvironment.startTurn.label, reportFailure: true },
      );
      return result._tag === "Success";
    },
  });
}

const NO_SWITCH_ATOM = Atom.make<"start" | "stop" | null>(null).pipe(
  Atom.withLabel("no3y-coordinator:none"),
);

// A primitive direction, so the thread bar re-renders only when the switch flips.
const switchAtom = Atom.family((key: string) => {
  const ref = parseScopedThreadKey(key);
  return Atom.make((get) => {
    const shell = ref === null ? null : get(environmentThreadShells.threadShellAtom(ref));
    return shell === null ? null : coordinatorSwitchOf(shell.source);
  }).pipe(Atom.withLabel(`no3y-coordinator:${key}`));
});

/** The thread ⋯ menu's switch; null where the thread cannot coordinate (a Petal, a sprint, or
    one's work). Disabled without the operate scope. */
export function useNo3yCoordinatorMenuItem(
  thread: CoordinatorThread | undefined,
): AppBarMenuItem | null {
  const key =
    thread === undefined
      ? null
      : scopedThreadKey(scopeThreadRef(thread.environmentId, thread.threadId));
  const direction = useAtomValue(key === null ? NO_SWITCH_ATOM : switchAtom(key));
  const canOperate = useEnvironmentScope(
    thread?.environmentId ?? null,
    AuthOrchestrationOperateScope,
  );
  if (thread === undefined || direction === null) return null;
  return {
    id: COORDINATOR_MENU_ID,
    title: COORDINATOR_SWITCH_LABELS[direction],
    icon: "point.3.connected.trianglepath.dotted",
    disabled: !canOperate,
    onPress: () => {
      if (!readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope)) return;
      void toggleNo3yCoordinator(thread);
    },
  };
}
