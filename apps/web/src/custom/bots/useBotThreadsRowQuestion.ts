/**
 * A panel row's open question, for a card that needs input — see
 * `.fork/customizations.yaml#fork-bot-work-threads`. Only those rows read their thread's detail,
 * as the conversation's inline question cards do (childRequestControls), and a derived string
 * wakes the row only when the words change.
 */
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";

import { derivePendingUserInputs } from "~/session-logic";
import { environmentThreadDetails } from "~/state/threads";

const NO_QUESTION_ATOM = Atom.make<string | null>(null).pipe(
  Atom.withLabel("fork-bot-row-question:none"),
);

const questionAtomFamily = Atom.family((key: string) => {
  const ref = parseScopedThreadKey(key);
  // Keys come only from scopedThreadKey below.
  if (ref === null) throw new Error(`Not a scoped thread key: ${key}`);
  return Atom.make((get) => {
    const requests = get(environmentThreadDetails.pendingRequestsAtom(ref));
    if (requests === null) return null;
    const [first] = derivePendingUserInputs(requests.userInputs);
    return first?.questions[0]?.question ?? null;
  }).pipe(Atom.setIdleTTL(0), Atom.withLabel(`fork-bot-row-question:${key}`));
});

/** The first open question's words; null unless the card needs input, and while it loads. */
export function useBotThreadsRowQuestion(ref: ScopedThreadRef, needsInput: boolean): string | null {
  return useAtomValue(needsInput ? questionAtomFamily(scopedThreadKey(ref)) : NO_QUESTION_ATOM);
}
