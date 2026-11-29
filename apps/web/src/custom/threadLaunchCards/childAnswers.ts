/**
 * What the owner answered a thread's question or approval, read off the thread itself, for a
 * host's answered card — see `.fork/customizations.yaml#fork-thread-launch-cards`. It holds
 * wherever the owner answered: on the card or in the thread. Reading the answers is client-runtime
 * forkChildRequests; this follows the child's detail until they show.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  childApprovalAnswers,
  childQuestionAnswers,
  type ForkRequestAnswer,
} from "@t3tools/client-runtime/fork-child-requests";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import { environmentThreadDetails } from "~/state/threads";

/** An answer never changes once given, so a card that has read one stops following its child. */
const answeredByKey = new Map<string, ForkRequestAnswer[]>();

/** Follows the child until the answer shows up: its card re-renders once, then reads the cache. */
const answersAtomFamily = Atom.family((key: string) => {
  const [environmentId, threadId, requestId, kind] = JSON.parse(key) as [
    EnvironmentId,
    ThreadId,
    string,
    "question" | "approval",
  ];
  return Atom.make((get) => {
    const projection = Option.getOrNull(
      get(environmentThreadDetails.stateAtom(scopeThreadRef(environmentId, threadId))).data,
    );
    const answers =
      projection === null
        ? null
        : kind === "question"
          ? childQuestionAnswers(projection.turnItems, requestId)
          : childApprovalAnswers(projection.runtimeRequests, projection.turnItems, requestId);
    if (answers !== null) answeredByKey.set(key, answers);
    return answers;
  }).pipe(
    Atom.setIdleTTL(0),
    Atom.withLabel(`child-answers:${scopedThreadKey(scopeThreadRef(environmentId, threadId))}`),
  );
});

const answeredAtomFamily = Atom.family((key: string) =>
  Atom.make<ForkRequestAnswer[] | null>(answeredByKey.get(key) ?? null).pipe(
    Atom.withLabel("child-answers:read"),
  ),
);

const NO_ANSWERS = Atom.make<ForkRequestAnswer[] | null>(null).pipe(
  Atom.withLabel("child-answers:none"),
);

/** The answers of the child's question or approval `requestId` for a settled card; null
    `requestId` reads nothing, so the card never subscribes to its child. */
export function useChildAnswers(
  thread: Pick<EnvironmentThreadShell, "environmentId" | "id">,
  requestId: string | null,
  kind: "question" | "approval",
): ForkRequestAnswer[] | null {
  const key =
    requestId === null ? null : JSON.stringify([thread.environmentId, thread.id, requestId, kind]);
  return useAtomValue(
    key === null
      ? NO_ANSWERS
      : answeredByKey.has(key)
        ? answeredAtomFamily(key)
        : answersAtomFamily(key),
  );
}
