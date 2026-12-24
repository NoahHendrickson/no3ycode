import {
  isListedThreadLineage,
  type ForkQuestionDelivery,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2RuntimeRequest,
  type OrchestrationV2Command,
  type OrchestrationV2Run,
  type OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderRequestKind } from "@t3tools/contracts/providerPolicy";
import { isSlashCommand } from "@t3tools/shared/composerTrigger";
import { isForkProjectLead } from "@t3tools/shared/forkBotTags";
import * as Effect from "effect/Effect";
import type { ProjectionStoreV2Shape } from "./ProjectionStore.ts";
import * as Schema from "effect/Schema";
import { forkBotWorkOwnerId } from "./forkBotWork.ts";
import { canWithdrawQuestion } from "./forkWaitingCards.ts";

export const isProviderRequestKind = Schema.is(ProviderRequestKind);
export const forkNoteHoldReason = "This lead note is waiting for an owner response.";

export function forkLeadSendOptions(
  sender: Parameters<typeof isForkProjectLead>[0] | undefined,
  timing: ForkQuestionDelivery["timing"] | undefined,
  linked = false,
) {
  return (sender ? isForkProjectLead(sender) : linked)
    ? { forkQuestionTiming: timing ?? "afterAnswer" }
    : {};
}

type Dispatch = Extract<OrchestrationV2Command, { type: "message.dispatch" }>;

const revisionReminder =
  "\n\nThis note does not answer the owner's question. Reconsider the premise and wait for the owner's decision before acting.";

type Projection = Pick<
  OrchestrationV2ThreadProjection,
  "thread" | "runtimeRequests" | "runs" | "providerTurns"
>;

export const planForkLeadNote = Effect.fn("forkLeadNotes.plan")(function* (
  command: Dispatch,
  projection: Projection,
  store: ProjectionStoreV2Shape,
) {
  if (
    !command.forkQuestionTiming ||
    command.creationSource !== "mcp" ||
    command.createdBy !== "agent"
  )
    return;
  const { thread } = projection;
  const owner = thread.forkWorkOwner;
  const sender = command.linkedSender;
  if (sender !== undefined) {
    if (
      !owner ||
      owner.local ||
      owner.threadId !== sender.threadId ||
      owner.environmentId !== sender.environmentId ||
      !isListedThreadLineage(thread.lineage)
    )
      return;
  } else if (!command.senderThreadId || forkBotWorkOwnerId(thread) !== command.senderThreadId)
    return;

  const pending = projection.runtimeRequests.filter(
    (request) =>
      request.status === "pending" &&
      (request.kind === "user_input" || isProviderRequestKind(request.kind)),
  );
  if (!pending.length) return;
  const requestIds = pending.map((request) => request.id);
  const slash = isSlashCommand(command);
  const text = slash ? command.text : "[Lead note] " + command.text;
  const wait = (reason?: ForkQuestionDelivery["reason"]) => ({
    delivery: { requestIds, timing: "afterAnswer" as const, ...(reason && { reason }) },
    text,
    queue: true,
    stop: undefined,
    detach: undefined,
  });
  if (pending.some((request) => isProviderRequestKind(request.kind)))
    return wait("approvalPending");
  if (command.forkQuestionTiming === "afterAnswer") return wait();
  if (slash || command.explicitQueue || command.freshContext || command.outputSchema)
    return wait("queuedCommand");

  const live = pending.filter((request) => request.responseCapability.type !== "message");
  const revision = {
    delivery: { requestIds, timing: "now" as const },
    text: text + revisionReminder,
  };
  if (!live.length) return { ...revision, queue: false, stop: undefined, detach: undefined };
  const [question] = live;
  const run = projection.runs.find((candidate) => candidate.status === "running");
  if (
    !question ||
    live.length !== 1 ||
    !canWithdrawQuestion(question) ||
    !run ||
    !projection.providerTurns.some(
      (turn) =>
        turn.id === question.providerTurnId &&
        turn.status === "running" &&
        turn.runAttemptId === run.activeAttemptId &&
        turn.nodeId === run.rootNodeId,
    )
  )
    return wait("notResumable");
  const { item, request } = yield* store.getRuntimeResponseContext(command.threadId, question.id);
  if (
    request?.status !== "pending" ||
    item?.type !== "user_input_request" ||
    !item.questions.length ||
    (yield* store.hasRunInterruptRequest(command.threadId, run.id))
  )
    return wait("notResumable");
  return {
    ...revision,
    queue: true,
    stop: {
      run,
      runId: run.id,
      reason: "Resuming with a project lead revision",
      skipsHeldQueue: true as const,
    },
    detach: {
      ...question,
      forkLeadDetached: true,
      responseCapability: { type: "message" },
    } satisfies OrchestrationV2RuntimeRequest,
  };
});

// Stop planning writes into a separate batch. If it fails, keep the live card and the queued note together.
export function deferForkRevision(
  events: OrchestrationV2DomainEvent[],
  runId: OrchestrationV2Run["id"],
  revision: ForkQuestionDelivery,
) {
  return events
    .filter(
      (event) =>
        !(
          event.type === "runtime-request.updated" &&
          event.payload.forkLeadDetached &&
          revision.requestIds.includes(event.payload.id)
        ),
    )
    .map((event): OrchestrationV2DomainEvent => {
      if (event.type === "run.created" && event.payload.id === runId) {
        return {
          ...event,
          payload: {
            ...event.payload,
            forkQuestionDelivery: {
              ...revision,
              timing: "afterAnswer",
              reason: "interruptFailed",
            },
          },
        };
      }
      if (
        event.type === "message.updated" &&
        event.payload.runId === runId &&
        event.payload.text.endsWith(revisionReminder)
      )
        return {
          ...event,
          payload: {
            ...event.payload,
            text: event.payload.text.slice(0, -revisionReminder.length),
          },
        };
      return event;
    });
}

export function forkNoteWaiting(
  run: OrchestrationV2Run,
  projection: Pick<Projection, "runtimeRequests" | "runs">,
) {
  const note = run.forkQuestionDelivery;
  return (
    note?.timing === "afterAnswer" &&
    (projection.runtimeRequests.some(
      (request) => request.status === "pending" && note.requestIds.includes(request.id),
    ) ||
      // An answer during the interrupt queues behind the revision. Let it pass the older notes.
      projection.runs.some(
        (candidate) =>
          candidate.status === "queued" &&
          note.requestIds.some((id) => candidate.userMessageId === `async-answer:${id}`),
      ))
  );
}
