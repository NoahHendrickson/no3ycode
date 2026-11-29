/**
 * A thread's open question or approval as a host's card reads it from outside the thread — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`: which request the card binds to, whether
 * it still waits, and what the owner answered. Shared by the Mac and iOS.
 */
import type {
  OrchestrationV2RuntimeRequest,
  ProviderApprovalDecision,
  RuntimeRequestId,
} from "@t3tools/contracts";

import { getQuestionAnswerText } from "./work-log/userInput.ts";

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

type RequestStatus = OrchestrationV2RuntimeRequest["status"];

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

interface AnsweredQuestionItem {
  readonly type: "user_input_request";
  readonly requestId: string;
  readonly questions: ReadonlyArray<{ readonly id: string; readonly question: string }>;
  readonly questionAnswer?:
    | {
        readonly questionTextById?: Readonly<Record<string, string>> | undefined;
        readonly answers: Readonly<Record<string, unknown>>;
      }
    | undefined;
}

const isApprovalItem = (item: {
  readonly type: string;
}): item is {
  readonly type: "approval_request";
  readonly requestId: string;
  readonly prompt?: string;
} => item.type === "approval_request";

const isQuestionItem = (item: { readonly type: string }): item is AnsweredQuestionItem =>
  item.type === "user_input_request";

/** Each question of the child's request `requestId` and the answer it got, or null when the
    request carries none (an answer older than the item's record of it). */
export function childQuestionAnswers(
  turnItems: ReadonlyArray<{ readonly type: string }>,
  requestId: string,
): ForkRequestAnswer[] | null {
  const item = turnItems
    .filter(isQuestionItem)
    .findLast((candidate) => candidate.requestId === requestId);
  const record = item?.questionAnswer;
  if (item === undefined || record === undefined) return null;
  const answers = Object.entries(record.answers).flatMap(([id, value]) => {
    const answer = getQuestionAnswerText(value);
    if (answer === "") return [];
    const question =
      record.questionTextById?.[id] ?? item.questions.find((entry) => entry.id === id)?.question;
    return [{ question: question ?? id, answer }];
  });
  return answers.length === 0 ? null : answers;
}

export const DECISION_WORDS: Partial<Record<ProviderApprovalDecision, string>> = {
  accept: "Approved",
  acceptForSession: "Approved for this session",
  acceptAlways: "Always approved",
  decline: "Declined",
  cancel: "Declined",
};

/** What the child's approval `requestId` asked and the decision it got, or null before one. */
export function childApprovalAnswers(
  runtimeRequests: ReadonlyArray<{
    readonly id: string;
    readonly kind: string;
    readonly decision?: ProviderApprovalDecision | undefined;
  }>,
  turnItems: ReadonlyArray<{ readonly type: string }>,
  requestId: string,
): ForkRequestAnswer[] | null {
  const request = runtimeRequests.find((candidate) => candidate.id === requestId);
  if (request?.decision === undefined) return null;
  const item = turnItems
    .filter(isApprovalItem)
    .findLast((candidate) => candidate.requestId === requestId);
  return [
    {
      question: item?.prompt ?? request.kind,
      answer: DECISION_WORDS[request.decision] ?? request.decision,
    },
  ];
}
