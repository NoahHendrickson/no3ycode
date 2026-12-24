/**
 * A panel row's open question, for a card that needs input, in the desktop app — see
 * `.fork/customizations.yaml#fork-bot-work-threads`. Only those rows read their thread's detail,
 * as the conversation's inline question cards do (childRequestControls).
 */
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useAtomValue } from "@effect/atom-react";

import { derivePendingUserInputs } from "~/session-logic";
import { environmentThreadDetails } from "~/state/threads";

import { botThreadsRowDetailAtom } from "./botThreadsRowDetailAtom";

const questionAtom = botThreadsRowDetailAtom("fork-bot-row-question", (get, ref) => {
  const requests = get(environmentThreadDetails.pendingRequestsAtom(ref));
  if (requests === null) return null;
  const [first] = derivePendingUserInputs(requests.userInputs);
  return first?.questions[0]?.question ?? null;
});

/** The first open question's words; null unless the card needs input, in a browser, and while
    it loads (the card then says its state). */
export function useBotThreadsRowQuestion(ref: ScopedThreadRef, needsInput: boolean): string | null {
  return useAtomValue(questionAtom(ref, needsInput));
}
