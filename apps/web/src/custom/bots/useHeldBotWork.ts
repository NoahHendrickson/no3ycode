/**
 * Keeps a panel owner's work in the shell rows while its Threads panel lists — see
 * `.fork/customizations.yaml#fork-panel-trimmed-children`. Shell snapshots leave out idle
 * subagents and older settled threads, so a coordinator's finished children and a sprint's or
 * Petal's settled work would drop out on the next snapshot. The owner's family read returns them.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect } from "react";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { threadFamilies } from "~/state/threads";

export function useHeldBotWork(ownerRef: ScopedThreadRef): void {
  const { environmentId, threadId } = ownerRef;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the owner's family in the thread family registry while the panel lists
  useEffect(
    () => threadFamilies.mount(appAtomRegistry, environmentId, threadId),
    [environmentId, threadId],
  );
}
