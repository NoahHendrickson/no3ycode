/**
 * A thread's question or approval, answered from the conversation that started it — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Drawn where the conversation's host answers
 * inline (forkThreadHost: a sprint). The thread's row heads a card with its arm turned down; the
 * answer goes to the thread itself, and the host hears it, so it can keep the card answered.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { setPendingUserInputCustomAnswer } from "@t3tools/client-runtime/state/pending-user-input";
import type { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ReactNode } from "react";

import {
  useChildApproval,
  useChildQuestion,
  useChildRequestAskedAt,
  useChildRequestPending,
} from "../childRequestControls";
import { ForkAnswering } from "./ForkAnswering";
import { ForkThreadHookRow, useOpenThreadBeside } from "./ForkThreadLaunchCards";
import {
  type ForkRequestAnswer,
  givenApprovalAnswer,
  givenQuestionAnswers,
} from "@t3tools/client-runtime/fork-child-requests";
import { useForkQuestionShown } from "./forkMergeCards";
import { useForkThreadHost } from "./forkThreadHost";
import {
  ForkAnsweredRequestCardView,
  ForkThreadApprovalCardView,
  ForkThreadOpenButton,
  ForkThreadQuestionCardView,
  ForkThreadTypedAnswer,
  HookedCard,
} from "./threadCardViews";

/** The thread's row over its request card, its arm turned down onto the card. Set off from the rows
    around it by the room forkTranscriptSpacing leaves it. */
function RequestFrame(props: {
  readonly thread: EnvironmentThreadShell;
  readonly hostRef: ScopedThreadRef | null;
  readonly kind: "question" | "approval";
  readonly children: ReactNode;
}) {
  return (
    <div className="pt-(--fork-request-card-above) pb-(--fork-request-card-below)">
      <HookedCard
        data-fork-thread-request-card={props.kind}
        row={
          <ForkThreadHookRow
            kind="request"
            arm="down"
            threadRef={scopeThreadRef(props.thread.environmentId, props.thread.id)}
            fallbackTitle={null}
            hostRef={props.hostRef}
          />
        }
      >
        {props.children}
      </HookedCard>
    </div>
  );
}

/** The thread's open question or approval `requestId`, to answer here; `settled` once the
    thread no longer waits on it, another of its requests still open; `hidden` once a question has
    left a project lead's chat, still open in its thread. */
export function ForkThreadRequestCard(props: {
  readonly thread: EnvironmentThreadShell;
  readonly hostRef: ScopedThreadRef | null;
  readonly kind: "question" | "approval";
  readonly requestId: RuntimeRequestId;
  readonly settled: ReactNode;
  readonly hidden: ReactNode;
}) {
  const pending = useChildRequestPending(props.thread, props.requestId);
  const askedAt = useChildRequestAskedAt(props.thread, props.requestId);
  const shown = useForkQuestionShown(props.requestId, askedAt);
  if (pending === false) return props.settled;
  if (props.kind === "question" && !shown) return props.hidden;
  return (
    <RequestFrame thread={props.thread} hostRef={props.hostRef} kind={props.kind}>
      <ForkAnswering>
        {props.kind === "question" ? (
          <ThreadQuestion
            thread={props.thread}
            hostRef={props.hostRef}
            requestId={props.requestId}
          />
        ) : (
          <ThreadApproval thread={props.thread} requestId={props.requestId} />
        )}
      </ForkAnswering>
    </RequestFrame>
  );
}

/** A settled question or approval whose answers the host kept: the card stays, with the
    question and the answer. */
export function ForkAnsweredRequestCard(props: {
  readonly thread: EnvironmentThreadShell;
  readonly hostRef: ScopedThreadRef | null;
  readonly kind: "question" | "approval";
  readonly answers: ReadonlyArray<ForkRequestAnswer>;
}) {
  return (
    <RequestFrame thread={props.thread} hostRef={props.hostRef} kind={props.kind}>
      <ForkAnsweredRequestCardView answers={props.answers} />
    </RequestFrame>
  );
}

/** The thread's question `requestId`, answered here; `inStack` inside a "needs you" card. */
export function ThreadQuestion(props: {
  readonly thread: EnvironmentThreadShell;
  readonly hostRef: ScopedThreadRef | null;
  readonly requestId: RuntimeRequestId;
  readonly inStack?: boolean;
}) {
  const { thread } = props;
  const host = useForkThreadHost();
  const openThread = useOpenThreadBeside(
    props.hostRef,
    scopeThreadRef(thread.environmentId, thread.id),
  );
  const controls = useChildQuestion(
    thread,
    (input, resolved) =>
      host?.onAnswered(thread, input.requestId, givenQuestionAnswers(input.questions, resolved)),
    props.requestId,
  );
  // Still loading the question: the row stands alone rather than over an empty card.
  if (controls === null) return null;
  const { question, answers, canAnswer, setDraft, advance } = controls;
  return (
    <ForkThreadQuestionCardView
      {...controls.panel}
      inStack={props.inStack}
      afterOptions={
        question === undefined || question.allowCustomAnswer === false ? null : (
          <ForkThreadTypedAnswer
            disabled={!canAnswer}
            value={answers[question.id]?.customAnswer ?? ""}
            onChange={(value) =>
              setDraft(
                question.id,
                setPendingUserInputCustomAnswer(question, answers[question.id], value),
              )
            }
            onSubmit={advance}
          />
        )
      }
      afterActions={<ForkThreadOpenButton onClick={openThread} />}
    />
  );
}

/** The thread's approval `requestId`, decided here; `inStack` inside a "needs you" card. */
export function ThreadApproval(props: {
  readonly thread: EnvironmentThreadShell;
  readonly requestId: RuntimeRequestId;
  readonly inStack?: boolean;
}) {
  const { thread } = props;
  const host = useForkThreadHost();
  const card = useChildApproval(
    thread,
    (approval, decision) =>
      host?.onAnswered(thread, approval.requestId, [givenApprovalAnswer(approval, decision)]),
    props.requestId,
  );
  return card === null ? null : <ForkThreadApprovalCardView {...card} inStack={props.inStack} />;
}
