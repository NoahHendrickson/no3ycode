/**
 * A thread's open question or approval as a host's card reads it from outside the thread — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`: which request the card binds to, whether
 * it still waits, and what the owner answered. Shared by the Mac and iOS.
 */
import type {
  OrchestrationV2PendingRuntimeRequestSummary,
  OrchestrationV2RuntimeRequest,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { ProviderApprovalDecision } from "@t3tools/contracts/providerPolicy";
import type { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Atom from "effect/reactivity/Atom";

import type { EnvironmentThreadState } from "./state/threadState.ts";
import { getQuestionAnswerText } from "@t3tools/shared/questionAnswers";

/** One question and what the owner answered; for an approval, what it asked and the decision. */
export interface ForkRequestAnswer {
  readonly question: string;
  readonly answer: string;
}

/** The open request a card names, or the thread's first when it names none. */
export function pendingRequestFor<T extends { readonly requestId: RuntimeRequestId }>(
  pending: ReadonlyArray<T>,
  requestId: RuntimeRequestId | undefined,
): T | undefined {
  return requestId === undefined
    ? pending[0]
    : pending.find((entry) => entry.requestId === requestId);
}

export type RequestStatus = OrchestrationV2RuntimeRequest["status"];

/** Whether the thread still waits on `requestId`; null while its detail loads. A detail that lists
    the request is current about it. One that does not can be a copy cached before the request, so
    the shell, always live, decides while it names the request. */
export function childRequestPendingOf(
  detailStatus: RequestStatus | null | undefined,
  requestId: RuntimeRequestId,
  shellRequestId: RuntimeRequestId | null,
): boolean | null {
  if (detailStatus != null) return detailStatus === "pending";
  if (shellRequestId === requestId) return true;
  return detailStatus === undefined ? null : false;
}

/** Each question of the child's request `requestId` and the answer it got, or null when the
    request carries none (an answer older than the item's record of it). */
export function childQuestionAnswers(
  turnItems: ReadonlyArray<OrchestrationV2TurnItem>,
  requestId: string,
): ForkRequestAnswer[] | null {
  const item = turnItems.findLast(
    (candidate) => candidate.type === "user_input_request" && candidate.requestId === requestId,
  );
  if (item?.type !== "user_input_request" || item.questionAnswer === undefined) return null;
  const record = item.questionAnswer;
  const answers = Object.entries(record.answers).flatMap(([id, value]) => {
    const answer = getQuestionAnswerText(value);
    if (answer === "") return [];
    const question =
      record.questionTextById?.[id] ?? item.questions.find((entry) => entry.id === id)?.question;
    return [{ question: question ?? id, answer }];
  });
  return answers.length === 0 ? null : answers;
}

const DECISION_WORDS: Partial<Record<ProviderApprovalDecision, string>> = {
  accept: "Approved",
  acceptForSession: "Approved for this session",
  acceptAlways: "Always approved",
  decline: "Declined",
  cancel: "Declined",
};

/** The answers the owner just gave on a question's card, for the host to note. */
export function givenQuestionAnswers(
  questions: ReadonlyArray<{ readonly id: string; readonly question: string }>,
  given: Readonly<Record<string, unknown>>,
): ForkRequestAnswer[] {
  return questions.map(({ id, question }) => {
    const answer = given[id];
    return { question, answer: Array.isArray(answer) ? answer.join(", ") : String(answer ?? "") };
  });
}

/** The decision the owner just made on an approval's card, for the host to note. */
export function givenApprovalAnswer(
  approval: { readonly detail?: string | undefined; readonly requestKind: string },
  decision: ProviderApprovalDecision,
): ForkRequestAnswer {
  return {
    question: approval.detail ?? approval.requestKind,
    answer: DECISION_WORDS[decision] ?? decision,
  };
}

/** What the child's approval `requestId` asked and the decision it got, or null before one. */
export function childApprovalAnswers(
  runtimeRequests: ReadonlyArray<{
    readonly id: string;
    readonly kind: string;
    readonly decision?: ProviderApprovalDecision | undefined;
  }>,
  turnItems: ReadonlyArray<OrchestrationV2TurnItem>,
  requestId: string,
): ForkRequestAnswer[] | null {
  const request = runtimeRequests.find((candidate) => candidate.id === requestId);
  if (request?.decision === undefined) return null;
  const item = turnItems.findLast(
    (candidate) => candidate.type === "approval_request" && candidate.requestId === requestId,
  );
  return [
    {
      question: (item?.type === "approval_request" ? item.prompt : undefined) ?? request.kind,
      answer: DECISION_WORDS[request.decision] ?? request.decision,
    },
  ];
}

const askedNow = Atom.family((iso: string) => Atom.make<string | null>(iso));

const NO_ANSWERS = Atom.make<ForkRequestAnswer[] | null>(null).pipe(
  Atom.withLabel("child-answers:none"),
);

/** One app's reads of its children's requests. Each follows the child's detail only while a card
    reads it. */
export function createForkChildRequestAtoms(
  threadStateAtom: (ref: ScopedThreadRef) => Atom.Atom<Pick<EnvironmentThreadState, "data">>,
) {
  type Kind = "question" | "approval";
  const keyOf = (ref: ScopedThreadRef, requestId: string, kind: Kind | null) =>
    JSON.stringify([ref.environmentId, ref.threadId, requestId, kind]);
  const read = (key: string) => {
    const [environmentId, threadId, requestId, kind] = JSON.parse(key) as [
      ScopedThreadRef["environmentId"],
      ScopedThreadRef["threadId"],
      string,
      Kind | null,
    ];
    return { ref: { environmentId, threadId }, requestId, kind };
  };

  const statuses = Atom.family((key: string) => {
    const { ref, requestId } = read(key);
    return Atom.make((get): RequestStatus | null | undefined => {
      const projection = Option.getOrNull(get(threadStateAtom(ref)).data);
      if (projection === null) return undefined;
      return projection.runtimeRequests.find((request) => request.id === requestId)?.status ?? null;
    }).pipe(Atom.setIdleTTL(0), Atom.withLabel(`child-request-status:${key}`));
  });

  const askedAt = Atom.family((key: string) => {
    const { ref, requestId } = read(key);
    return Atom.make((get): string | null => {
      const projection = Option.getOrNull(get(threadStateAtom(ref)).data);
      const request = projection?.runtimeRequests.find((candidate) => candidate.id === requestId);
      return request === undefined ? null : DateTime.formatIso(request.createdAt);
    }).pipe(Atom.setIdleTTL(0), Atom.withLabel(`child-request-asked-at:${key}`));
  });

  /** An answer never changes once given, so a card that has read one stops following its child. */
  const answeredByKey = new Map<string, ForkRequestAnswer[]>();

  /** Follows the child until the answer shows up: its card re-renders once, then reads the cache. */
  const answers = Atom.family((key: string) => {
    const { ref, requestId, kind } = read(key);
    return Atom.make((get) => {
      const projection = Option.getOrNull(get(threadStateAtom(ref)).data);
      const found =
        projection === null
          ? null
          : kind === "question"
            ? childQuestionAnswers(projection.turnItems, requestId)
            : childApprovalAnswers(projection.runtimeRequests, projection.turnItems, requestId);
      if (found !== null) answeredByKey.set(key, found);
      return found;
    }).pipe(Atom.setIdleTTL(0), Atom.withLabel(`child-answers:${key}`));
  });

  const answered = Atom.family((key: string) =>
    Atom.make<ForkRequestAnswer[] | null>(answeredByKey.get(key) ?? null).pipe(
      Atom.withLabel("child-answers:read"),
    ),
  );

  return {
    /** One request's status in the child's detail: undefined while it loads, null when it lacks it. */
    requestStatusAtom: (ref: ScopedThreadRef, requestId: RuntimeRequestId) =>
      statuses(keyOf(ref, requestId, null)),
    /** When the open request `requestId` was asked (ISO): from the shell's `pending` when that is
        it, which needs no wait, else from the child's detail, null while that loads. */
    requestAskedAtAtom: (
      ref: ScopedThreadRef,
      requestId: RuntimeRequestId,
      pending: OrchestrationV2PendingRuntimeRequestSummary | null,
    ): Atom.Atom<string | null> =>
      pending?.id === requestId
        ? askedNow(DateTime.formatIso(pending.createdAt))
        : askedAt(keyOf(ref, requestId, null)),
    /** The answers to the child's question or approval `requestId`, for a settled card, wherever
        the owner gave them; at null it never subscribes to the child. */
    answersAtom: (ref: ScopedThreadRef, requestId: string | null, kind: Kind) => {
      if (requestId === null) return NO_ANSWERS;
      const key = keyOf(ref, requestId, kind);
      return answeredByKey.has(key) ? answered(key) : answers(key);
    },
  };
}
