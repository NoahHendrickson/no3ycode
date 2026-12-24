/**
 * How a coordinator hosts the threads its conversation names — see
 * `.fork/customizations.yaml#fork-coordinator-threads` and `#fork-thread-launch-cards`. A subagent
 * opens in the standard right panel, and a child's question is answered on its card in place; once
 * settled, the card shows the question and its answer, read off the child.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { useRightPanelStore } from "~/rightPanelStore";
import { readThreadShell } from "~/state/entities";
import { forkDelegatedQuestionOf } from "@t3tools/client-runtime/fork-work-reports";
import { useChildAnswers } from "../threadLaunchCards/childAnswers";
import { ForkAnsweredRequestCard } from "../threadLaunchCards/ForkThreadRequestCard";
import type { ForkThreadHost } from "../threadLaunchCards/forkThreadHost";

/** A settled card: the question and what the owner answered, read off the child, else
    `fallback`. */
const AnsweredRequest: ForkThreadHost["AnsweredRequest"] = (props) => {
  const answers = useChildAnswers(props.thread, props.requestId, props.kind);
  return answers === null ? (
    props.fallback
  ) : (
    <ForkAnsweredRequestCard
      thread={props.thread}
      hostRef={props.hostRef}
      kind={props.kind}
      answers={answers}
    />
  );
};

/** One per coordinator, so the timeline's context value holds still across renders. */
const hosts = new Map<string, ForkThreadHost>();

/** The coordinator's host, for its timeline (ThreadTimeline's forkThreadHost). */
export function coordinatorThreadHost(
  coordinatorRef: ScopedThreadRef,
  embedded: boolean,
): ForkThreadHost {
  const key = JSON.stringify([scopedThreadKey(coordinatorRef), embedded]);
  const known = hosts.get(key);
  if (known !== undefined) return known;
  const host: ForkThreadHost = {
    hostRef: coordinatorRef,
    delegatedQuestionOf: forkDelegatedQuestionOf,
    // An embedded chat borrows the lead’s panel. Leave navigation to the caller there.
    openThread: (ref) => {
      if (
        embedded ||
        ref.environmentId !== coordinatorRef.environmentId ||
        ref.threadId === coordinatorRef.threadId
      )
        return false;
      if (readThreadShell(ref)?.lineage.relationshipToParent !== "subagent") return false;
      useRightPanelStore.getState().openThread(coordinatorRef, ref.threadId);
      return true;
    },
    // The answer reaches the child; the coordinator keeps no record of it.
    onAnswered: () => {},
    AnsweredRequest,
  };
  hosts.set(key, host);
  return host;
}
