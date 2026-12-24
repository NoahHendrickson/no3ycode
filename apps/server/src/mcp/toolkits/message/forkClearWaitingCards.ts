/**
 * `clear_waiting_cards`: a project's lead puts away cards that no longer apply, its own or its
 * threads' — see `.fork/customizations.yaml#fork-lead-clears-cards`. It can only name a card its
 * project has open (readForkWaitingCards), so never an approval or another project's.
 */
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { RuntimeRequestId, TrimmedNonEmptyString } from "@t3tools/contracts/baseSchemas";
import { forkOfferDismissal } from "@t3tools/shared/forkNextSteps";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";

import {
  type ForkWaitingCard,
  readForkWaitingCards,
} from "../../../orchestration-v2/forkWaitingCards.ts";
import * as ProjectionStore from "../../../orchestration-v2/ProjectionStore.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import { assertSameLink } from "../../linkOrigin.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import {
  assertTargetWithinLimits,
  type Caller,
  dispatchFailure,
  loadCaller,
  newCommandId,
  unavailable,
} from "../../threadAccess.ts";

/* oxlint-disable t3code/no-untranslated-copy -- read by the agent, never shown as UI copy */
export const ForkClearWaitingCardsTool = Tool.make("clear_waiting_cards", {
  description:
    "Project leads only. Clear cards waiting on your owner that clearly no longer apply, by the keys T3 Code lists with your messages: what they ask has happened, your owner decided it in words, or newer work replaced it. Age alone is no reason; when unsure, leave it. A turn waiting on a question you clear is told `because` and carries on without an answer.",
  parameters: Schema.Struct({
    cards: Schema.NonEmptyArray(
      Schema.Struct({
        key: Schema.String,
        because: TrimmedNonEmptyString.check(Schema.isMaxLength(300)),
      }),
    ),
  }),
  success: Schema.Struct({ message: Schema.String }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ProjectionStore.ProjectionStoreV2,
    SecureRandom.SecureRandom,
    ThreadManagementService.ThreadManagementService,
  ],
})
  .annotate(Tool.Title, "Clear outdated cards")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.forkProjectLeadsOnly);

const clearCard = Effect.fn("mcp.forkClearWaitingCard")(function* (
  caller: Caller & { readonly caller: NonNullable<Caller["caller"]> },
  card: ForkWaitingCard,
  because: string,
) {
  const { threads } = caller;
  const threadId = card.thread.id;
  if (threadId !== caller.caller.id) {
    yield* assertTargetWithinLimits(caller.limits, card.thread);
    yield* assertSameLink(caller, card.thread);
  }
  if (card.kind === "question") {
    yield* threads
      .dispatch({
        type: "thread.user-input.withdraw",
        commandId: yield* newCommandId(),
        threadId,
        requestId: RuntimeRequestId.make(card.id),
        because,
      })
      .pipe(Effect.mapError(dispatchFailure));
    return card.waitingTurn
      ? "cleared."
      : "cleared. No turn was waiting on it, so its thread wasn't told. If it has work left to do, tell it with t3_thread_send.";
  }
  const setTag = Effect.fnUntraced(function* (tag: string, tagged: boolean) {
    yield* threads
      .dispatch({ type: "thread.tag.set", commandId: yield* newCommandId(), threadId, tag, tagged })
      .pipe(Effect.mapError(dispatchFailure));
  });
  const { add, remove } = forkOfferDismissal(card.thread.tags, card.id);
  yield* setTag(add, true);
  for (const stale of remove) yield* setTag(stale, false).pipe(Effect.ignore);
  return "cleared.";
});

export const forkClearWaitingCards = McpToolAccess.writesThreads(
  // The targets are known only once the keys are looked up; clearCard checks each.
  () => [],
  Effect.fn("mcp.forkClearWaitingCards")(function* (input: {
    readonly cards: ReadonlyArray<{ readonly key: string; readonly because: string }>;
  }) {
    const context = yield* loadCaller();
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const { caller } = context;
    const open =
      caller === undefined
        ? null
        : yield* readForkWaitingCards(projections, caller.id).pipe(Effect.mapError(unavailable));
    if (caller === undefined || open === null) {
      return yield* new OrchestratorMcpFailure({
        code: "invalid_request",
        message: "Only a project's lead can clear the cards waiting in it.",
      });
    }
    const outcomes = yield* Effect.forEach(input.cards, ({ key, because }) => {
      const card = open.find((candidate) => candidate.key === key);
      // Said, not refused: the owner may have just answered or dismissed it.
      if (card === undefined) return Effect.succeed(`${key}: not open, nothing to clear.`);
      return clearCard({ ...context, caller }, card, because).pipe(
        Effect.map((outcome) => `${key}: ${outcome}`),
        Effect.catch((error) => Effect.succeed(`${key}: not cleared. ${error.message}`)),
      );
    });
    return { message: outcomes.join("\n") };
  }),
);
