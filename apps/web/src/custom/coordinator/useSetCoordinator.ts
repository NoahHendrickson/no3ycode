/** Switching a thread's coordinating on or off — see
    `.fork/customizations.yaml#fork-coordinator-threads`. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { FORK_COORDINATOR_TAG, isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";

import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import { closeBotThreadsPanel } from "../bots/botThreadsPanelStore";
import { useTellThread } from "../useTellThread";
import {
  COORDINATOR_MENU_ID,
  COORDINATOR_START_MESSAGE,
  COORDINATOR_STOP_MESSAGE,
  switchCoordinator,
} from "@t3tools/client-runtime/fork-coordinator-threads";

type CoordinatorThread = Pick<EnvironmentThreadShell, "environmentId" | "id" | "source">;

/** Tags or untags the thread, then tells it, behind whatever it is doing. */
export function useSetCoordinator(): (thread: CoordinatorThread, on: boolean) => Promise<void> {
  const setTag = useOrchestrationCommand(threadEnvironment.setTag);
  const tell = useTellThread();
  return async (thread, on) => {
    if (isForkCoordinatorThread(thread.source) === on) return;
    await switchCoordinator(on, {
      setTag: (tagged) =>
        setTag({
          environmentId: thread.environmentId,
          input: { threadId: thread.id, tag: FORK_COORDINATOR_TAG, tagged },
        }),
      tell: async () => {
        const ref = scopeThreadRef(thread.environmentId, thread.id);
        const sent = await tell(ref, on ? COORDINATOR_START_MESSAGE : COORDINATOR_STOP_MESSAGE);
        if (sent && !on) closeBotThreadsPanel(ref);
        return sent;
      },
    });
  };
}

/** The thread menus' pick of the switch (the sidebar's and the chat header's): true when `id` is
    it, and then flips the thread's coordinating once the menu's own operate check passes. */
export function useCoordinatorMenuPick(): (
  id: string,
  thread: CoordinatorThread,
  canOperate: () => boolean,
) => id is typeof COORDINATOR_MENU_ID {
  const setCoordinator = useSetCoordinator();
  return (id, thread, canOperate): id is typeof COORDINATOR_MENU_ID => {
    if (id !== COORDINATOR_MENU_ID) return false;
    if (canOperate()) void setCoordinator(thread, !isForkCoordinatorThread(thread.source));
    return true;
  };
}
