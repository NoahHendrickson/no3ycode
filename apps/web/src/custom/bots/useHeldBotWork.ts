/**
 * Keeps a host's work in the shell rows while its Threads panel lists or its conversation shows
 * (`.fork/customizations.yaml#fork-panel-trimmed-children`): shell snapshots leave out idle
 * subagents and older settled threads, and the host's family read returns them.
 */
import { useAtomValue } from "@effect/atom-react";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { hostFamiliesAtom } from "../hostChildThreads";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useEffect } from "react";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { threadFamilies } from "~/state/threads";

export function useHeldBotWork(ownerRef: ScopedThreadRef): void {
  const families = useAtomValue(hostFamiliesAtom(threadKey(ownerRef)));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the owner's family in the thread family registry while the panel lists or the conversation shows
  useEffect(() => {
    const releases = families.map(({ environmentId, threadId }) =>
      threadFamilies.mount(appAtomRegistry, environmentId, threadId),
    );
    return () => {
      for (const release of releases) release();
    };
  }, [families]);
}
