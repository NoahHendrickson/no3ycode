/**
 * Read keys for a sprint's folder — see `.fork/customizations.yaml#fork-sprints`. The sprint and
 * its threads write these files, so a key moves whenever one of the sprint's runs starts or ends
 * (a thread's report wakes it), and with each local save or add.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { useBotDigestConversation } from "../bots/useAnsweredBotDigestAsks";

/** The key for `revisionedQuery` at local revision `local`. */
export function useSprintReadKey(sprintRef: ScopedThreadRef): (local: number) => string {
  const revision = useBotDigestConversation(scopedThreadKey(sprintRef))?.revision ?? "";
  return (local) => `${revision}:${local}`;
}
