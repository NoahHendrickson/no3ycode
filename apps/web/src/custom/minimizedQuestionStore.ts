/**
 * Which question cards are minimized — see `.fork/customizations.yaml#fork-pending-user-input`.
 * Keyed and pruned like the question's answers and step (`userInputDraftKey`).
 */
import {
  onThreadRequestsResolved,
  pruneResolvedUserInputDrafts,
} from "@t3tools/client-runtime/state/thread-requests";
import { create } from "zustand";

/** Longer than a double-click or double-tap takes. */
const JUST_OPENED_MS = 500;

/** "minimized", or when the card was last opened again. */
const useMinimizedQuestions = create<Record<string, "minimized" | number>>(() => ({}));

export function useQuestionMinimized(requestKey: string) {
  return useMinimizedQuestions((state) => state[requestKey] === "minimized");
}

export function setQuestionMinimized(requestKey: string, minimized: boolean) {
  useMinimizedQuestions.setState({ [requestKey]: minimized ? "minimized" : performance.now() });
}

/**
 * An answer is never sent unseen: a minimized card opens instead, and the second click of a
 * double-click, which lands on the Submit that opened under it, sends nothing.
 */
export function holdUnseenAnswer(requestKey: string): boolean {
  const state = useMinimizedQuestions.getState()[requestKey];
  if (state === "minimized") {
    setQuestionMinimized(requestKey, false);
    return true;
  }
  return state !== undefined && performance.now() - state < JUST_OPENED_MS;
}

/** A submit that waits (dictation, a compressing image) resumes with the card as it was then. */
export function captureQuestionMinimized(requestKey: string): () => void {
  const state = useMinimizedQuestions.getState()[requestKey];
  return () => {
    if (useMinimizedQuestions.getState()[requestKey] === state) return;
    useMinimizedQuestions.setState({ [requestKey]: state ?? 0 });
  };
}

onThreadRequestsResolved(({ environmentId, threadId, pendingRequestIds }) => {
  useMinimizedQuestions.setState(
    (existing) =>
      pruneResolvedUserInputDrafts(existing, environmentId, threadId, pendingRequestIds),
    true,
  );
});
