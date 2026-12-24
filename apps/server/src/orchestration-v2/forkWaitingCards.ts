/**
 * What waits on the owner in a project, as its lead reads and clears it — see
 * `.fork/customizations.yaml#fork-lead-clears-cards`: the lead's and its threads' open next steps,
 * and its threads' questions. Approvals are never read here, so a lead can't touch one.
 */
import type {
  OrchestrationV2RuntimeRequest,
  OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { isForkProjectLead } from "@t3tools/shared/forkBotTags";
import { forkOffersOnShell } from "@t3tools/shared/forkNextSteps";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { forkBotWorkOwnerId } from "./forkBotWork.ts";
import type { ProjectionStoreV2 } from "./ProjectionStore.ts";

export interface ForkWaitingCard {
  /** Short, for the lead to name it by. */
  readonly key: string;
  readonly kind: "steps" | "question";
  /** The offer's or request's id. */
  readonly id: string;
  /** The thread that offers or asks. */
  readonly thread: OrchestrationV2ThreadShell;
  /** ISO. */
  readonly since: string;
  /** What it asks, and the picks it gives. */
  readonly asks: string;
  readonly picks: ReadonlyArray<string>;
  /** A question a turn is paused on, so the turn is told when it is cleared. */
  readonly waitingTurn?: boolean;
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

/** A withdrawn question, whose turn may still wait to be told. Nothing else cancels one by decision. */
export function isWithdrawnQuestion(
  request: Pick<OrchestrationV2RuntimeRequest, "kind" | "status" | "decision">,
): boolean {
  return (
    request.kind === "user_input" && request.status === "cancelled" && request.decision === "cancel"
  );
}

/** What a turn that waits on a withdrawn question reads instead of an answer. */
export function withdrawnQuestionText(because: string): string {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- read by the agent, never shown as UI copy
  return `[T3 Code: the project's lead withdrew this question, which no longer applies: ${because} This is not an answer and approves nothing. Don't ask it again. Carry on without it, or end your turn if nothing is left to do.]`;
}

/** The cards open in the project `leadId` leads, oldest first; null when it leads none. They come
    from the same shells as the owner's own cards (client-runtime forkWaiting). */
export const readForkWaitingCards = Effect.fn("readForkWaitingCards")(function* (
  projections: Pick<
    ProjectionStoreV2["Service"],
    "getThread" | "getShellSnapshot" | "getThreadRecords" | "getRuntimeResponseContext"
  >,
  leadId: ThreadId,
) {
  if (!isForkProjectLead(yield* projections.getThread(leadId))) return null;
  const { threads } = yield* projections.getShellSnapshot({ location: "active", familyOf: leadId });
  const cards: ForkWaitingCard[] = [];
  for (const thread of threads) {
    if (thread.id !== leadId && forkBotWorkOwnerId(thread) !== leadId) continue;
    for (const offer of forkOffersOnShell(thread)) {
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
    if (thread.id === leadId || thread.pendingRuntimeRequest === null) continue;
    // The shell has one request, approvals first, and a question can wait behind it.
    const { runtimeRequests } = yield* projections.getThreadRecords(
      thread.id,
      ["runtimeRequests"],
      { runtimeRequestStatuses: ["pending"] },
    );
    for (const request of runtimeRequests.filter(canWithdrawQuestion)) {
      const { item } = yield* projections.getRuntimeResponseContext(thread.id, request.id);
      const questions = item?.type === "user_input_request" ? item.questions : [];
      cards.push({
        key: cardKey(request.id),
        kind: "question",
        id: request.id,
        thread,
        since: DateTime.formatIso(request.createdAt),
        asks: questions.map((question) => question.question).join(" "),
        picks: questions.flatMap((question) => question.options.map((option) => option.label)),
        waitingTurn: request.responseCapability.type === "live",
      });
    }
  }
  return cards.sort((left, right) => left.since.localeCompare(right.since));
});
