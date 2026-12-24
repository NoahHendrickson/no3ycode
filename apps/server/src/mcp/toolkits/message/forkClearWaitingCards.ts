/**
 * `clear_waiting_cards`: a project's lead puts away cards that no longer apply, its own or its
 * threads', and brings back ones its chat hid after a day — see
 * `.fork/customizations.yaml#fork-lead-clears-cards`. It can only name a card its project has open
 * (readForkWaitingCards), so never an approval or another project's.
 */
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { RuntimeRequestId, TrimmedNonEmptyString } from "@t3tools/contracts/baseSchemas";
import { FORK_ALL_CARDS, forkCardShownAgain } from "@t3tools/shared/forkCardExpiry";
import { forkOfferDismissal } from "@t3tools/shared/forkNextSteps";
import * as DateTime from "effect/DateTime";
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
    "Project leads only. Clear outdated cards, or bring hidden ones back, by the keys T3 Code lists with your messages. Clear a card once its subject was finished, merged, replaced or decided by your owner. Check a suspected one first; age alone is no reason, and if still unsure, leave it. Never clear a question its thread still needs answered. A turn waiting on a question you clear is told `because` and carries on without an answer.",
  parameters: Schema.Struct({
    cards: Schema.optional(
      Schema.Array(
        Schema.Struct({
          key: Schema.String,
          because: TrimmedNonEmptyString.check(Schema.isMaxLength(300)),
        }),
      ),
    ).annotate({ description: "Cards to clear." }),
    show: Schema.optional(Schema.Array(Schema.String)).annotate({
      description: `Keys of hidden cards to show in your chat for another day, only when your owner asks. "${FORK_ALL_CARDS}" shows every one, with those of threads on linked machines, which the list leaves out.`,
    }),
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
  .annotate(Tool.Title, "Update waiting cards")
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
  if (card.showOnly === true) return "not cleared. Only an answer closes this question.";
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

/** Brings `key` back to the lead's chat, on every client, and says what became of it. */
const showCard = Effect.fn("mcp.forkShowWaitingCard")(function* (
  caller: Caller & { readonly caller: NonNullable<Caller["caller"]> },
  open: ReadonlyArray<ForkWaitingCard>,
  key: string,
) {
  const card = open.find((candidate) => candidate.key === key);
  if (key !== FORK_ALL_CARDS) {
    if (card === undefined) return "not open, nothing to show.";
    if (!card.hidden) return "already in your chat.";
  }
  const { id: threadId, tags } = caller.caller;
  const setTag = Effect.fnUntraced(function* (tag: string, tagged: boolean) {
    yield* caller.threads
      .dispatch({ type: "thread.tag.set", commandId: yield* newCommandId(), threadId, tag, tagged })
      .pipe(Effect.mapError(dispatchFailure));
  });
  const now = DateTime.toEpochMillis(yield* DateTime.now);
  const { add, remove } = forkCardShownAgain(tags, key, now);
  yield* setTag(add, true);
  for (const stale of remove) yield* setTag(stale, false).pipe(Effect.ignore);
  return card === undefined
    ? `${open.filter(({ hidden }) => hidden).length} hidden here, and any on linked machines, are back in your chat for a day.`
    : "back in your chat for a day.";
});

export const forkClearWaitingCards = McpToolAccess.writesThreads(
  // The targets are known only once the keys are looked up; clearCard checks each.
  () => [],
  Effect.fn("mcp.forkClearWaitingCards")(function* (input: {
    readonly cards?: ReadonlyArray<{ readonly key: string; readonly because: string }> | undefined;
    readonly show?: ReadonlyArray<string> | undefined;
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
        message: "Only a project's lead can clear or show the cards waiting in it.",
      });
    }
    const cleared = yield* Effect.forEach(input.cards ?? [], ({ key, because }) => {
      const card = open.find((candidate) => candidate.key === key);
      // Said, not refused: the owner may have just answered or dismissed it.
      if (card === undefined) return Effect.succeed(`${key}: not open, nothing to clear.`);
      return clearCard({ ...context, caller }, card, because).pipe(
        Effect.map((outcome) => `${key}: ${outcome}`),
        Effect.catch((error) => Effect.succeed(`${key}: not cleared. ${error.message}`)),
      );
    });
    const shown = yield* Effect.forEach(input.show ?? [], (key) =>
      showCard({ ...context, caller }, open, key).pipe(
        Effect.map((outcome) => `${key}: ${outcome}`),
        Effect.catch((error) => Effect.succeed(`${key}: not shown. ${error.message}`)),
      ),
    );
    return { message: [...cleared, ...shown].join("\n") || "Name a card to clear or show." };
  }),
);
