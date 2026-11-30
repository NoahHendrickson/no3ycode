/**
 * Keeps a host's work in the shell rows while its Threads panel lists or its conversation shows
 * (`.fork/customizations.yaml#fork-panel-trimmed-children`): shell snapshots leave out idle
 * subagents and older settled threads, and the host's family read returns them.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect } from "react";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { threadFamilies } from "~/state/threads";

export function useHeldBotWork(ownerRef: ScopedThreadRef | null): void {
  const environmentId = ownerRef?.environmentId ?? null;
  const threadId = ownerRef?.threadId ?? null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the owner's family in the thread family registry while the panel lists or the conversation shows
  useEffect(
    () =>
      environmentId === null || threadId === null
        ? undefined
        : threadFamilies.mount(appAtomRegistry, environmentId, threadId),
    [environmentId, threadId],
  );
}
