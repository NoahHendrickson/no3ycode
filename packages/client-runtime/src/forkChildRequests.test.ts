import { describe, expect, it } from "vite-plus/test";

import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";

import {
  childApprovalAnswers,
  childQuestionAnswers,
  childRequestPendingOf,
  pendingRequestFor,
} from "./forkChildRequests.ts";

/** Turn items with only the fields these readers use. */
const items = (...list: ReadonlyArray<object>) => list as unknown as OrchestrationV2TurnItem[];

// The live case: a Claude child's AskUserQuestion, answered "Red" on the coordinator's card.
const requestId = "runtime-request:child-toolu";
const answered = {
  type: "user_input_request",
  requestId,
  questions: [{ id: "Which color should I use?", question: "Which color should I use?" }],
  questionAnswer: {
    requestId,
    questionTextById: { "Which color should I use?": "Which color should I use?" },
    answers: { "Which color should I use?": "Red" },
    attachmentsByQuestionId: {},
  },
};

describe("childQuestionAnswers", () => {
  it("reads each question and its answer off the child's answered question item", () => {
    expect(childQuestionAnswers(items({ type: "assistant_message" }, answered), requestId)).toEqual(
      [{ question: "Which color should I use?", answer: "Red" }],
    );
  });

  it("names a question by its item's text when the record has none, and joins picks", () => {
    const item = {
      ...answered,
      questions: [{ id: "q1", question: "Which colors?" }],
      questionAnswer: { answers: { q1: ["Red", "Blue"] } },
    };
    expect(childQuestionAnswers(items(item), requestId)).toEqual([
      { question: "Which colors?", answer: "Red, Blue" },
    ]);
  });

  it("finds nothing for another request, an unanswered one or an empty answer", () => {
    expect(childQuestionAnswers(items(answered), "runtime-request:other")).toBeNull();
    const { questionAnswer: _none, ...pending } = answered;
    expect(childQuestionAnswers(items(pending), requestId)).toBeNull();
    const blank = { ...answered, questionAnswer: { answers: { q: "" } } };
    expect(childQuestionAnswers(items(blank), requestId)).toBeNull();
  });
});

describe("childApprovalAnswers", () => {
  const approvalId = "runtime-request:child-approval";
  const asked = { type: "approval_request", requestId: approvalId, prompt: "Run vp i?" };
  it("reads what the approval asked and the decision it got, wherever it was given", () => {
    const requests = [{ id: approvalId, kind: "command", decision: "accept" as const }];
    expect(childApprovalAnswers(requests, items(asked), approvalId)).toEqual([
      { question: "Run vp i?", answer: "Approved" },
    ]);
    expect(
      childApprovalAnswers([{ id: approvalId, kind: "command" }], items(asked), approvalId),
    ).toBeNull();
  });
});

describe("pendingRequestFor", () => {
  it("binds a card to its report's request, not the thread's first open one", () => {
    const older = { requestId: RuntimeRequestId.make("request-1") };
    const newer = { requestId: RuntimeRequestId.make("request-2") };
    expect(pendingRequestFor([older, newer], newer.requestId)).toBe(newer);
    expect(pendingRequestFor([older, newer], RuntimeRequestId.make("request-3"))).toBeUndefined();
    // A caller naming none keeps the first.
    expect(pendingRequestFor([older, newer], undefined)).toBe(older);
  });
});

describe("childRequestPendingOf", () => {
  const asked = RuntimeRequestId.make("request-1");
  it("trusts a detail that lists the request, and the thread list over one older than it", () => {
    // A detail cached before the question was asked does not list it: the thread list decides.
    expect(childRequestPendingOf(null, asked, asked)).toBe(true);
    expect(childRequestPendingOf(undefined, asked, asked)).toBe(true);
    // A current detail wins, even before the thread list catches up with an answer.
    expect(childRequestPendingOf("resolved", asked, asked)).toBe(false);
    // A second open request the thread list does not name.
    expect(childRequestPendingOf("pending", asked, RuntimeRequestId.make("request-2"))).toBe(true);
    expect(childRequestPendingOf(null, asked, null)).toBe(false);
    expect(childRequestPendingOf(undefined, asked, null)).toBeNull();
  });
});
