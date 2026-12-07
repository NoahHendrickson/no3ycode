/**
 * What the owner answered a thread's question or approval, read off the thread itself, for a
 * host's answered card — see `.fork/customizations.yaml#fork-thread-launch-cards`. It holds
 * wherever the owner answered: on the card or in the thread.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  createForkChildRequestAtoms,
  type ForkRequestAnswer,
} from "@t3tools/client-runtime/fork-child-requests";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

import { environmentThreadDetails } from "~/state/threads";

export const childRequestAtoms = createForkChildRequestAtoms(environmentThreadDetails.stateAtom);

/** The answers of the child's question or approval `requestId` for a settled card; null
    `requestId` reads nothing, so the card never subscribes to its child. */
export function useChildAnswers(
  thread: Pick<EnvironmentThreadShell, "environmentId" | "id">,
  requestId: string | null,
  kind: "question" | "approval",
): ForkRequestAnswer[] | null {
  return useAtomValue(
    childRequestAtoms.answersAtom(scopeThreadRef(thread.environmentId, thread.id), requestId, kind),
  );
}
