/**
 * The next steps a thread has open — see `.fork/customizations.yaml#fork-next-steps`. The only place
 * that decides whether an offer is open: the clients draw what the thread's shell carries, and the
 * thread's agent is told of the rest with each message (forkNextStepsNote).
 */
import {
  type ForkNextStepsOffer,
  type MessageId,
  RunId,
  type ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import { FORK_BOT_THREAD_TAG, FORK_BOT_WORK_TAG_PREFIX } from "@t3tools/shared/forkBotTags";
import {
  FORK_NEXT_STEPS_LOOKBACK,
  FORK_OFFER_NEXT_STEPS_TOOL_NAME,
  forkNextStepsCallOf,
  isForkOfferDismissed,
} from "@t3tools/shared/forkNextSteps";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";
import type * as Statement from "effect/sql/Statement";

import type { ProjectionStoreV2 } from "./ProjectionStore.ts";

/** persistence/forkSchema's index of these calls: a lead's thread holds thousands of other items. */
const CALLS_INDEX = "fork_next_steps_calls_idx";
// SQLite uses a partial index only for a read that spells its condition the same way.
const IS_CALL = (alias: string) =>
  `${alias}type = 'dynamic_tool' AND ${alias}inline_work_output = 1 AND json_valid(${alias}payload_json) AND json_extract(${alias}payload_json, '$.toolName') GLOB '*${FORK_OFFER_NEXT_STEPS_TOOL_NAME.replaceAll("_", "?")}'`;

export const FORK_NEXT_STEPS_CALLS_INDEX_SQL = `
  CREATE INDEX IF NOT EXISTS ${CALLS_INDEX}
  ON orchestration_v2_projection_turn_items(thread_id, ordinal)
  WHERE ${IS_CALL("")}
`;

/** No label is longer, so a longer message picks no step. */
const MAX_LABEL_CHARS = 100;

/** The shell query's column: thread `t`'s latest offer_next_steps calls and the messages since the
    oldest of them, for forkOpenOffers; null with no call. A call counts once its turn completes. Left
    out are messages taken back (their turn rewound, or removed from the queue), notices and idle
    compactions. Settling or archiving the thread puts its offers away. */
export function forkOpenNextStepsColumn(
  sql: SqlClient.SqlClient,
  isIdleCompactionMessage: (alias: string) => Statement.Fragment,
): Statement.Fragment {
  return sql`CASE WHEN t.archived_at IS NULL
    AND (
      instr(t.payload_json, ${`"${FORK_BOT_THREAD_TAG}"`}) > 0
      OR instr(t.payload_json, ${`"${FORK_BOT_WORK_TAG_PREFIX}`}) > 0
    )
    AND json_extract(t.payload_json, '$.settledAt') IS NULL
  THEN (
    SELECT json_object(
      'calls', json_group_array(json(call.value)),
      'messages', json((
        SELECT json_group_array(json_object(
          'id', message.message_id,
          'text', substr(COALESCE(json_extract(message.payload_json, '$.text'), ''), 1, ${MAX_LABEL_CHARS * 2}),
          'turn', answered.ordinal,
          'steer', json(CASE WHEN message.message_id = json_extract(answered.payload_json, '$.userMessageId')
            THEN 'false' ELSE 'true' END),
          'at', message.created_at
        ))
        FROM orchestration_v2_projection_runs answered
          INDEXED BY orchestration_v2_projection_runs_thread_ordinal_idx
        CROSS JOIN orchestration_v2_projection_messages message
          INDEXED BY orchestration_v2_projection_messages_run_idx
          ON message.run_id = answered.run_id
        WHERE answered.thread_id = t.thread_id AND answered.ordinal >= MIN(call.turn)
          AND answered.status <> 'rolled_back'
          AND NOT (
            answered.status = 'cancelled'
            AND json_extract(answered.payload_json, '$.startedAt') IS NULL
          )
          AND message.role = 'user'
          AND json_extract(message.payload_json, '$.notification') IS NULL
          AND json_extract(message.payload_json, '$.delegatedCompletion') IS NULL
          AND NOT ${isIdleCompactionMessage("message")}
      ))
    )
    FROM (
      SELECT offering.ordinal AS turn, json_object(
        'id', item.turn_item_id,
        'runId', item.run_id,
        'turn', offering.ordinal,
        'at', COALESCE(json_extract(item.payload_json, '$.startedAt'), item.updated_at),
        'toolName', json_extract(item.payload_json, '$.toolName'),
        'input', json_extract(item.payload_json, '$.input'),
        'output', json_extract(item.payload_json, '$.output')
      ) AS value
      FROM orchestration_v2_projection_turn_items item
        INDEXED BY ${sql.literal(CALLS_INDEX)}
      CROSS JOIN orchestration_v2_projection_runs offering ON offering.run_id = item.run_id
      WHERE item.thread_id = t.thread_id AND ${sql.literal(IS_CALL("item."))}
        AND item.status = 'completed' AND offering.status = 'completed'
      -- An item's ordinal starts over with each provider session, so the turn comes first.
      ORDER BY offering.ordinal DESC, item.ordinal DESC
      LIMIT ${FORK_NEXT_STEPS_LOOKBACK}
    ) call
    HAVING MIN(call.turn) IS NOT NULL
  ) END`;
}

const decodeNextSteps = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      /** Newest first. */
      calls: Schema.Array(
        Schema.Struct({
          id: TurnItemId,
          runId: RunId,
          turn: Schema.Number,
          at: Schema.String,
          toolName: Schema.String,
          input: Schema.Unknown,
          output: Schema.Unknown,
        }),
      ),
      messages: Schema.Array(
        Schema.Struct({
          id: Schema.String,
          text: Schema.String,
          turn: Schema.Number,
          /** Sent into the turn, rather than the prompt that started it. */
          steer: Schema.Boolean,
          at: Schema.String,
        }),
      ),
    }),
  ),
);

const picksStep = (offer: Pick<ForkNextStepsOffer, "steps">, text: string) =>
  offer.steps.find((step) => step.label === text.trim());

/** The thread's open offers, newest first, read from forkOpenNextStepsColumn. An offer is open until
    a message says one of its steps word for word (a click does), its owner dismisses it, or its agent
    closes it. `except` reads them as they were before that message. */
export function forkOpenOffers(
  row: string | null,
  tags: ReadonlyArray<string> | undefined,
  except?: MessageId,
): ReadonlyArray<ForkNextStepsOffer> {
  const read = row === null ? null : Option.getOrNull(decodeNextSteps(row));
  if (read === null) return [];
  const messages = read.messages.filter((message) => message.id !== except);
  const closed = new Set<string>();
  const offers: ForkNextStepsOffer[] = [];
  let offeredIn: number | null = null;
  for (const call of read.calls) {
    const offered = forkNextStepsCallOf({ ...call, status: "completed" });
    if (offered === null) continue;
    const { steps, close } = offered;
    // A turn that offers twice corrected itself.
    if (steps.length > 0 && offeredIn !== call.turn) {
      offeredIn = call.turn;
      const offer = { id: call.id, runId: call.runId, offeredAt: call.at, steps };
      const answered = messages.some(
        (message) =>
          (message.turn > call.turn ||
            (message.turn === call.turn && message.steer && message.at > call.at)) &&
          // Before calls named what they close, any message closed an offer.
          (close === null || picksStep(offer, message.text) !== undefined),
      );
      if (
        !answered &&
        !isForkOfferDismissed(tags, offer.id) &&
        !steps.some((step) => closed.has(step.label))
      ) {
        offers.push(offer);
      }
    }
    for (const label of close ?? []) closed.add(label);
  }
  return offers;
}

/** forkOpenOffers as the shell carries them. */
export function forkNextStepsOnShell([latest, ...earlier]: ReadonlyArray<ForkNextStepsOffer>) {
  if (latest === undefined) return {};
  return { forkNextSteps: latest, ...(earlier.length > 0 && { forkEarlierNextSteps: earlier }) };
}

const labelsOf = (offers: ReadonlyArray<Pick<ForkNextStepsOffer, "steps">>) =>
  offers
    .map((offer) => offer.steps.map((step) => JSON.stringify(step.label)).join(", "))
    .join("; ");

/** What the agent reads after a message sent while its offers were open: which one it picks from,
    since the chat may have moved on, and what is still open, so it closes what the message settles. */
function forkNextStepsNote(
  openBefore: ReadonlyArray<ForkNextStepsOffer>,
  text: string,
): string | null {
  const from = openBefore.find((offer) => picksStep(offer, text) !== undefined);
  const stillOpen = openBefore.filter((offer) => offer !== from);
  const detail = from === undefined ? undefined : picksStep(from, text)?.detail;
  const notes = [
    from === undefined
      ? null
      : `This message picks one of the next steps you offered earlier: ${labelsOf([from])}.${detail === undefined ? "" : ` You described it as ${JSON.stringify(detail)}.`} Those buttons are closed now.`,
    stillOpen.length === 0
      ? null
      : `Next steps you offered earlier are still open to the user as buttons: ${labelsOf(stillOpen)}. If any are now answered or out of date, close them with offer_next_steps (\`close\`). Leave the rest open and don't repeat them.`,
  ].filter((note) => note !== null);
  return notes.length === 0 ? null : `[T3 Code: ${notes.join(" ")}]`;
}

/** `text`, as the provider gets it, with forkNextStepsNote after it. A slash command or skill takes
    nothing added, and no failed read, defects included, may hold a message back. */
export const withForkNextStepsNote = Effect.fn("withForkNextStepsNote")(function* (
  projections: Pick<ProjectionStoreV2["Service"], "getForkOpenOffers">,
  threadId: ThreadId,
  message: { readonly id: MessageId; readonly text: string },
  text: string,
) {
  if (/^\s*[/$]/u.test(message.text)) return text;
  const readFailed = (cause: unknown) =>
    Effect.logWarning("fork-next-steps.read-failed", { threadId, cause }).pipe(Effect.as([]));
  const openBefore = yield* projections
    .getForkOpenOffers(threadId, message.id)
    .pipe(Effect.catch(readFailed), Effect.catchDefect(readFailed));
  const note = forkNextStepsNote(openBefore, message.text);
  return note === null ? text : `${text}\n\n${note}`;
});
