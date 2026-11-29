/**
 * A thread's question or approval, answered from the conversation that started it — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Drawn where the conversation's host answers
 * inline (forkThreadHost: a sprint). The thread's row heads a card with its arm turned down; the
 * answer goes to the thread itself, and the host hears it, so it can keep the card answered.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { setPendingUserInputCustomAnswer } from "@t3tools/client-runtime/state/pending-user-input";
import type { RuntimeRequestId, ScopedThreadRef } from "@t3tools/contracts";
import type { ComponentProps, ReactNode } from "react";

import { ComposerBannerStack } from "~/components/chat/ComposerBannerStack";
import { ComposerPendingUserInputPanel } from "~/components/chat/ComposerPendingUserInputPanel";

import {
  useChildApproval,
  useChildQuestion,
  useChildRequestPending,
} from "../childRequestControls";
import { CheckIcon } from "../icons/lucide-hugeicons";
import { ForkThreadHookRow, HookedCard, useOpenThreadBeside } from "./ForkThreadLaunchCards";
import { DECISION_WORDS } from "./childAnswers";
import { type ForkRequestAnswer, useForkThreadHost } from "./forkThreadHost";

/** Shared inline card surface under a thread row (question, answered request, ready-to-merge). */
export const FORK_THREAD_CARD_SURFACE = "overflow-hidden rounded-xl border border-border";

/** Ruled into sections as the Questions card above the composer is; only the question is filled. */
const CARD = `max-w-xl ${FORK_THREAD_CARD_SURFACE} [&_[data-fork-pending-user-input-question]]:bg-card [&_[data-fork-pending-user-input-question]]:border-b [&_[data-fork-pending-user-input-question]]:border-border`;

/** The thread's row, its arm turned down onto the card. */
function RequestRow(props: {
  readonly thread: EnvironmentThreadShell;
  readonly hostRef: ScopedThreadRef | null;
}) {
  return (
    <ForkThreadHookRow
      kind="request"
      arm="down"
      threadRef={scopeThreadRef(props.thread.environmentId, props.thread.id)}
      fallbackTitle={null}
      hostRef={props.hostRef}
    />
  );
}

/** @public — a live request under `row`: the question's card (ForkThreadQuestionCardView, which
    draws its own surface) or the approval. */
export function ForkThreadRequestCardView(props: {
  readonly row: ReactNode;
  readonly kind: "question" | "approval";
  readonly children: ReactNode;
}) {
  return (
    <HookedCard row={props.row} requestKind={props.kind}>
      {props.kind === "question" ? (
        props.children
      ) : (
        <div className="max-w-xl">{props.children}</div>
      )}
    </HookedCard>
  );
}

/** @public — the question's card as drawn: the composer's Questions panel in the inline surface. */
export function ForkThreadQuestionCardView(
  props: ComponentProps<typeof ComposerPendingUserInputPanel>,
) {
  return (
    <div className={CARD}>
      <ComposerPendingUserInputPanel {...props} />
    </div>
  );
}

/** @public — a settled request under `row`: each question, then its answer. */
export function ForkAnsweredRequestCardView(props: {
  readonly row: ReactNode;
  readonly kind: "question" | "approval";
  readonly answers: ReadonlyArray<ForkRequestAnswer>;
}) {
  return (
    <HookedCard row={props.row} requestKind={props.kind}>
      <div className={`${CARD} divide-y divide-border`} data-fork-thread-request-answered="">
        {props.answers.map((entry) => (
          <div key={entry.question} className="flex flex-col gap-1.5 px-4 py-3 text-sm">
            <p className="text-muted-foreground wrap-anywhere">{entry.question}</p>
            <p className="flex items-center gap-2 text-foreground">
              <CheckIcon className="size-3.5 shrink-0" />
              <span className="min-w-0 wrap-anywhere">{entry.answer}</span>
            </p>
          </div>
        ))}
      </div>
    </HookedCard>
  );
}

/** The thread's open question or approval `requestId`, to answer here; `settled` once the
    thread no longer waits on it, another of its requests still open. */
export function ForkThreadRequestCard(props: {
  readonly thread: EnvironmentThreadShell;
  readonly hostRef: ScopedThreadRef | null;
  readonly kind: "question" | "approval";
  readonly requestId: RuntimeRequestId;
  readonly settled: ReactNode;
}) {
  const pending = useChildRequestPending(props.thread, props.requestId);
  if (pending === false) return props.settled;
  return (
    <ForkThreadRequestCardView
      row={<RequestRow thread={props.thread} hostRef={props.hostRef} />}
      kind={props.kind}
    >
      {props.kind === "question" ? (
        <ThreadQuestion thread={props.thread} hostRef={props.hostRef} requestId={props.requestId} />
      ) : (
        <ThreadApproval thread={props.thread} requestId={props.requestId} />
      )}
    </ForkThreadRequestCardView>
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
    <ForkAnsweredRequestCardView
      row={<RequestRow thread={props.thread} hostRef={props.hostRef} />}
      kind={props.kind}
      answers={props.answers}
    />
  );
}

function ThreadQuestion(props: {
  readonly thread: EnvironmentThreadShell;
  readonly hostRef: ScopedThreadRef | null;
  readonly requestId: RuntimeRequestId;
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
      host?.onAnswered(
        thread,
        input.requestId,
        input.questions.map((entry) => {
          const given = resolved[entry.id];
          return {
            question: entry.question,
            answer: Array.isArray(given) ? given.join(", ") : String(given ?? ""),
          };
        }),
      ),
    props.requestId,
  );
  // Still loading the question: the row stands alone rather than over an empty card.
  if (controls === null) return null;
  const { question, answers, canAnswer, setDraft, advance } = controls;
  return (
    <ForkThreadQuestionCardView
      {...controls.panel}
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

/** @public — a third choice under the question's options, sent with Submit like them. */
export function ForkThreadTypedAnswer(props: {
  readonly disabled: boolean;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit: () => void;
}) {
  return (
    <div className="px-2 pt-1">
      <input
        type="text"
        aria-label="Your own answer"
        className="h-10 w-full rounded-lg border border-border/60 bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground/70 focus-visible:border-ring disabled:opacity-64 dark:bg-input/32"
        placeholder="Or type your own answer"
        disabled={props.disabled}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        onKeyDown={(event) => {
          // Enter while an IME composes picks a candidate, not the answer.
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          props.onSubmit();
        }}
        data-testid="fork-thread-request-typed-answer"
      />
    </div>
  );
}

/** @public — the question card's Open thread, at the end of its actions. */
export function ForkThreadOpenButton(props: { readonly onClick: () => void }) {
  return (
    <button
      type="button"
      className="ms-auto h-8 shrink-0 rounded-md px-2.5 text-sm text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      onClick={props.onClick}
    >
      Open thread
    </button>
  );
}

function ThreadApproval(props: {
  readonly thread: EnvironmentThreadShell;
  readonly requestId: RuntimeRequestId;
}) {
  const { thread } = props;
  const host = useForkThreadHost();
  const controls = useChildApproval(
    thread,
    (approval, decision) =>
      host?.onAnswered(thread, approval.requestId, [
        {
          question: approval.detail ?? approval.requestKind,
          answer: DECISION_WORDS[decision] ?? decision,
        },
      ]),
    props.requestId,
  );
  return controls === null ? null : <ComposerBannerStack items={[controls.notice()]} />;
}
