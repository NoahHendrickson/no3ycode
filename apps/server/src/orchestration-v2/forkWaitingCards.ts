/**
 * What waits on the owner in a project, as its lead reads and clears it — see
 * `.fork/customizations.yaml#fork-lead-clears-cards`: the lead's and its threads' open next steps,
 * and its threads' questions. Approvals are never read here, so a lead can't touch one.
 */
import type {
  ForkNextStepsOffer,
  OrchestrationV2RuntimeRequest,
  OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import { isForkProjectLead } from "@t3tools/shared/forkBotTags";
import { forkCardHidesAt, forkCardKey } from "@t3tools/shared/forkCardExpiry";
import { forkOffersOnShell } from "@t3tools/shared/forkNextSteps";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { forkBotWorkOwnerId } from "./forkBotWork.ts";
import type { ProjectionStoreV2 } from "./ProjectionStore.ts";

interface ForkCardFacts {
  /** The pull requests it is about. */
  readonly pullRequests: ReadonlyArray<ThreadPullRequestLink>;
  /** Its thread has started a turn since. */
  readonly workedSince: boolean;
  readonly settled: boolean;
}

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
  /** The title of the thread the lead's own steps are about. */
  readonly about?: string | undefined;
  /** What happened to its subject, which tells the lead whether it still applies. */
  readonly facts: ForkCardFacts;
  /** A question a turn is paused on, so the turn is told when it is cleared. */
  readonly waitingTurn?: boolean;
  /** A question the lead can bring back but not clear (canWithdrawQuestion). */
  readonly showOnly?: boolean;
  /** Too old for the lead's chat (forkCardHidesAt), though still open. */
  readonly hidden: boolean;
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

const NAMED_PULL_REQUESTS = /(?:#|\bPRs? |\bpull request )(\d+)/giu;

/** The pull requests a card is about: those its steps name, wherever in the project
    they are linked, and its thread's own latest two, not ones it linked for reference or their
    stacks. A number two repositories share says nothing. */
function pullRequestsAbout(
  steps: ForkNextStepsOffer["steps"],
  subject: OrchestrationV2ThreadShell | undefined,
  linked: ReadonlyArray<ThreadPullRequestLink>,
): ReadonlyArray<ThreadPullRequestLink> {
  const about = new Map(
    readable(subject)
      .filter(
        ({ source, snapshot }) =>
          source === "created" || source === "manual" || snapshot?.headBranch === subject?.branch,
      )
      .slice(-2)
      .map((link) => [link.url, link]),
  );
  const said = steps.map((step) => `${step.label} ${step.detail ?? ""}`).join(" ");
  for (const [, number] of said.matchAll(NAMED_PULL_REQUESTS)) {
    const named = new Map(
      linked.filter((link) => link.number === Number(number)).map((link) => [link.url, link]),
    );
    if (named.size === 1) for (const [url, link] of named) about.set(url, link);
  }
  return [...about.values()];
}

const readable = (thread: OrchestrationV2ThreadShell | undefined) =>
  (thread?.pullRequests ?? []).filter(
    (link) => link.source !== "stack-dismissed" && link.snapshot !== null,
  );

/** The thread has started a turn since the card, so what it asks may be settled. */
function workedSince(thread: OrchestrationV2ThreadShell | undefined, since: string): boolean {
  const started = thread?.latestRunStartedAt;
  return started != null && DateTime.toEpochMillis(started) > Date.parse(since);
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
  const lead = yield* projections.getThread(leadId);
  if (!isForkProjectLead(lead)) return null;
  const now = DateTime.toEpochMillis(yield* DateTime.now);
  const keyed = (card: Omit<ForkWaitingCard, "key" | "hidden">): ForkWaitingCard => {
    const hidesAt = forkCardHidesAt(card, lead.tags);
    return { ...card, key: forkCardKey(card.id), hidden: hidesAt !== null && hidesAt <= now };
  };
  const { threads } = yield* projections.getShellSnapshot({ location: "active", familyOf: leadId });
  const family = threads.filter(
    (thread) => thread.id === leadId || forkBotWorkOwnerId(thread) === leadId,
  );
  const linked = family.flatMap(readable);
  const factsOf = (
    subject: OrchestrationV2ThreadShell | undefined,
    since: string,
    steps: ForkNextStepsOffer["steps"] = [],
  ): ForkCardFacts => ({
    pullRequests: pullRequestsAbout(steps, subject, linked),
    workedSince: workedSince(subject, since),
    settled: subject?.settledAt != null,
  });
  const cards: ForkWaitingCard[] = [];
  for (const thread of family) {
    for (const offer of forkOffersOnShell(thread)) {
      const subject =
        thread.id === leadId ? family.find((candidate) => candidate.id === offer.about) : thread;
      cards.push(
        keyed({
          kind: "steps",
          id: offer.id,
          thread,
          since: offer.offeredAt ?? "",
          asks: "",
          picks: offer.steps.map((step) => step.label),
          about: thread.id === leadId ? subject?.title : undefined,
          facts: factsOf(subject, offer.offeredAt ?? "", offer.steps),
        }),
      );
    }
    if (thread.id === leadId || thread.pendingRuntimeRequest === null) continue;
    // The shell has one request, approvals first, and a question can wait behind it.
    const { runtimeRequests } = yield* projections.getThreadRecords(
      thread.id,
      ["runtimeRequests"],
      { runtimeRequestStatuses: ["pending"] },
    );
    for (const request of runtimeRequests.filter(({ kind }) => kind === "user_input")) {
      const { item } = yield* projections.getRuntimeResponseContext(thread.id, request.id);
      const questions = item?.type === "user_input_request" ? item.questions : [];
      cards.push(
        keyed({
          kind: "question",
          id: request.id,
          thread,
          since: DateTime.formatIso(request.createdAt),
          asks: questions.map((question) => question.question).join(" "),
          picks: questions.flatMap((question) => question.options.map((option) => option.label)),
          facts: factsOf(thread, DateTime.formatIso(request.createdAt)),
          showOnly: !canWithdrawQuestion(request),
          waitingTurn: request.responseCapability.type === "live",
        }),
      );
    }
  }
  return cards.sort((left, right) => left.since.localeCompare(right.since));
});
