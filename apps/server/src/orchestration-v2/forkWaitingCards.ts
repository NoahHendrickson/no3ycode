/**
 * What waits on the owner in a project, as its lead reads and clears it — see
 * `.fork/customizations.yaml#fork-lead-clears-cards`: the lead's and its threads' open next steps,
 * and its threads' questions. Approvals are never read here, so a lead can't touch one.
 */
import {
  isListedThreadLineage,
  type OrchestrationV2AppThread,
  type OrchestrationV2RuntimeRequest,
  OrchestrationV2RuntimeRequestJson,
  OrchestrationV2UserInputQuestion,
  type ThreadId,
} from "@t3tools/contracts";
import { forkBotWorkOwner, forkBotWorkTag, isForkSprintThread } from "@t3tools/shared/forkBotTags";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";
import type * as Statement from "effect/sql/Statement";

import { forkOpenNextStepsColumn, forkOpenOffers } from "./forkOpenNextSteps.ts";

export interface ForkWaitingCard {
  /** Short, for the lead to name it by. */
  readonly key: string;
  readonly kind: "steps" | "question";
  /** The offer's or request's id. */
  readonly id: string;
  /** The thread that offers or asks. */
  readonly thread: OrchestrationV2AppThread;
  /** ISO. */
  readonly since: string;
  /** What it asks, and the picks it gives. */
  readonly asks: string;
  readonly picks: ReadonlyArray<string>;
}

/** FNV-1a: request and item ids run to 100 characters, which the lead would read every turn. */
function cardKey(id: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < id.length; index++) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** Whether the thread that asked can be told its question is withdrawn. A live question holds its
    turn open and takes only an answer. Claude's and Codex's are the agent's own and take any words;
    another provider's can be a form, where words would be sent as its value. */
export function canWithdrawQuestion(
  request: Pick<
    OrchestrationV2RuntimeRequest,
    "kind" | "status" | "nativeRequestRef" | "responseCapability"
  >,
): boolean {
  if (request.kind !== "user_input" || request.status !== "pending") return false;
  if (request.responseCapability.type === "message") return true;
  const driver = request.nativeRequestRef?.driver;
  return (
    request.responseCapability.type === "live" && (driver === "claudeAgent" || driver === "codex")
  );
}

/** What the thread that asked reads instead of an answer. */
export function withdrawnQuestionText(because: string): string {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- read by the agent, never shown as UI copy
  return `[T3 Code: the project's lead withdrew this question, which no longer applies: ${because} This is not an answer and approves nothing. Don't ask it again. Carry on without it, or end your turn if nothing is left to do.]`;
}

const decodeQuestions = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Array(
      Schema.Struct({
        request: OrchestrationV2RuntimeRequestJson,
        questions: Schema.Array(OrchestrationV2UserInputQuestion),
      }),
    ),
  ),
);

/** The cards open in the project `leadId` leads, oldest first; null when it leads none. */
export const readForkWaitingCards = Effect.fnUntraced(function* <E>(
  sql: SqlClient.SqlClient,
  isIdleCompactionMessage: (alias: string) => Statement.Fragment,
  decodeThread: (payload: string) => Effect.Effect<OrchestrationV2AppThread, E>,
  leadId: ThreadId,
) {
  const [leadRow] = yield* sql<{ readonly payload_json: string }>`
    SELECT payload_json FROM orchestration_v2_projection_threads WHERE thread_id = ${leadId}`;
  if (leadRow === undefined) return null;
  const lead = yield* decodeThread(leadRow.payload_json);
  if (!isForkSprintThread(lead.tags) || !isListedThreadLineage(lead.lineage)) return null;
  const rows = yield* sql<{
    readonly payload_json: string;
    readonly next_steps: string | null;
    readonly questions: string;
  }>`
    SELECT * FROM (
      SELECT t.payload_json,
        ${forkOpenNextStepsColumn(sql, isIdleCompactionMessage)} AS next_steps,
        (
          SELECT json_group_array(json_object(
            'request', json(request.payload_json),
            'questions', json_extract(item.payload_json, '$.questions')
          ))
          FROM orchestration_v2_projection_runtime_requests request
          JOIN orchestration_v2_projection_turn_items item
            ON item.thread_id = request.thread_id AND item.node_id = request.node_id
            AND item.type = 'user_input_request'
            AND json_extract(item.payload_json, '$.requestId') = request.runtime_request_id
          WHERE request.thread_id = t.thread_id AND request.status = 'pending'
            AND request.kind = 'user_input' AND t.thread_id <> ${leadId}
        ) AS questions
      FROM orchestration_v2_projection_threads t
      WHERE t.deleted_at IS NULL AND t.archived_at IS NULL
        AND (t.thread_id = ${leadId} OR instr(t.payload_json, ${`"${forkBotWorkTag(leadId)}"`}) > 0)
        AND json_extract(t.payload_json, '$.lineage.relationshipToParent') IS NOT 'subagent'
    ) WHERE next_steps IS NOT NULL OR questions <> '[]'`;
  const cards: ForkWaitingCard[] = [];
  for (const row of rows) {
    const thread = yield* decodeThread(row.payload_json);
    // A side chat inherits its thread's tags; a payload can name the tag elsewhere, as in its title.
    if (
      !isListedThreadLineage(thread.lineage) ||
      (thread.id !== leadId && forkBotWorkOwner(thread.tags) !== leadId)
    ) {
      continue;
    }
    for (const offer of forkOpenOffers(row.next_steps, thread.tags)) {
      cards.push({
        key: cardKey(offer.id),
        kind: "steps",
        id: offer.id,
        thread,
        since: offer.offeredAt ?? "",
        asks: "",
        picks: offer.steps.map((step) => step.label),
      });
    }
    for (const { request, questions } of Option.getOrElse(
      decodeQuestions(row.questions),
      () => [],
    )) {
      if (!canWithdrawQuestion(request)) continue;
      cards.push({
        key: cardKey(request.id),
        kind: "question",
        id: request.id,
        thread,
        since: DateTime.formatIso(request.createdAt),
        asks: questions.map((question) => question.question).join(" "),
        picks: questions.flatMap((question) => question.options.map((option) => option.label)),
      });
    }
  }
  return cards.sort((left, right) => left.since.localeCompare(right.since));
});
