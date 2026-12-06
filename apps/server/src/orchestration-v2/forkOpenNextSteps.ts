/**
 * A thread's open offer of next steps on its shell — see `.fork/customizations.yaml#fork-next-steps`.
 * The only place that decides whether an offer is open: the thread's own view and its project's chat
 * both draw what the shell carries.
 */
import {
  type ForkNextStepsOffer,
  type OrchestrationV2TurnItem,
  type RunId,
} from "@t3tools/contracts";
import { FORK_BOT_THREAD_TAG, FORK_BOT_WORK_TAG_PREFIX } from "@t3tools/shared/forkBotTags";
import {
  FORK_OFFER_NEXT_STEPS_TOOL_NAME,
  forkNextStepsFromToolItem,
} from "@t3tools/shared/forkNextSteps";
import type * as SqlClient from "effect/sql/SqlClient";
import type * as Statement from "effect/sql/Statement";

/** How many of a thread's newest turns an offer is looked for in, which keeps each shell read
    bounded on a lead its threads woke all night. */
const FORK_OPEN_NEXT_STEPS_LOOKBACK = 200;

/** The shell query's column: the turn item of the offer thread `t` has open, or null.
    An offer opens once its turn completes. Any message answers it, from its owner or another agent,
    unless it was taken back (its turn rewound, or removed from the queue). Notices and idle
    compactions are no one's answer. Settling or archiving the thread puts the offer away. */
export function forkOpenNextStepsColumn(
  sql: SqlClient.SqlClient,
  isIdleCompactionMessage: (alias: string) => Statement.Fragment,
): Statement.Fragment {
  const answers = (message: string, run: string) => sql`(
    ${sql.literal(message)}.role = 'user'
    AND json_extract(${sql.literal(message)}.payload_json, '$.notification') IS NULL
    AND json_extract(${sql.literal(message)}.payload_json, '$.delegatedCompletion') IS NULL
    AND NOT ${isIdleCompactionMessage(message)}
    AND ${sql.literal(run)}.status <> 'rolled_back'
    AND NOT (
      ${sql.literal(run)}.status = 'cancelled'
      AND json_extract(${sql.literal(run)}.payload_json, '$.startedAt') IS NULL
    )
  )`;
  return sql`CASE WHEN t.archived_at IS NULL
    AND (
      instr(t.payload_json, ${`"${FORK_BOT_THREAD_TAG}"`}) > 0
      OR instr(t.payload_json, ${`"${FORK_BOT_WORK_TAG_PREFIX}`}) > 0
    )
    AND json_extract(t.payload_json, '$.settledAt') IS NULL
  THEN (
    SELECT item.payload_json
    FROM (
      -- The turn of the last answer, joined so it is found once and not for each turn below.
      SELECT answered.ordinal
      FROM orchestration_v2_projection_runs answered
      JOIN orchestration_v2_projection_messages prompt
        ON prompt.message_id = json_extract(answered.payload_json, '$.userMessageId')
      WHERE answered.thread_id = t.thread_id AND ${answers("prompt", "answered")}
      ORDER BY answered.ordinal DESC
      LIMIT 1
    ) last_answer
    CROSS JOIN (
      SELECT recent.run_id, recent.ordinal, recent.status
      FROM orchestration_v2_projection_runs recent
      WHERE recent.thread_id = t.thread_id
      ORDER BY recent.ordinal DESC
      LIMIT ${FORK_OPEN_NEXT_STEPS_LOOKBACK}
    ) offering
    CROSS JOIN orchestration_v2_projection_turn_items item
      INDEXED BY orchestration_v2_projection_turn_items_run_ordinal_idx
    WHERE offering.status = 'completed'
      AND offering.ordinal >= last_answer.ordinal
      AND item.run_id = offering.run_id
      AND item.type = 'dynamic_tool' AND item.status = 'completed'
      AND item.inline_work_output = 1
      AND json_extract(item.payload_json, '$.toolName') LIKE ${`%${FORK_OFFER_NEXT_STEPS_TOOL_NAME}`}
      -- Nor does a message sent into a turn already running.
      AND NOT EXISTS (
        SELECT 1
        FROM orchestration_v2_projection_messages steer
        JOIN orchestration_v2_projection_runs steered ON steered.run_id = steer.run_id
        WHERE steer.thread_id = t.thread_id
          AND steer.created_at > COALESCE(
            json_extract(item.payload_json, '$.startedAt'), item.updated_at
          )
          AND ${answers("steer", "steered")}
      )
    ORDER BY offering.ordinal DESC, item.ordinal DESC
    LIMIT 1
  ) END`;
}

/** forkOpenNextStepsColumn's turn item, read as the offer. */
export function forkNextStepsOfferOf(
  item: OrchestrationV2TurnItem | null,
): (ForkNextStepsOffer & { readonly runId: RunId }) | null {
  if (item?.type !== "dynamic_tool" || item.runId === null) return null;
  const steps = forkNextStepsFromToolItem(item);
  return steps === null ? null : { id: item.id, runId: item.runId, steps };
}
