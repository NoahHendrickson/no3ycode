import {
  isListedThreadLineage,
  ProviderRequestKind,
  type OrchestrationV2Command,
  type OrchestrationV2Run,
  type OrchestrationV2ThreadProjection,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { forkBotWorkOwnerId } from "./forkBotWork.ts";
import { canWithdrawQuestion } from "./forkWaitingCards.ts";

const isApproval = Schema.is(ProviderRequestKind);

type Projection = Pick<
  OrchestrationV2ThreadProjection,
  "thread" | "runtimeRequests" | "runs" | "providerTurns"
>;

export function forkLeadNote(
  command: Extract<OrchestrationV2Command, { type: "message.dispatch" }>,
  projection: Projection,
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

  const pending = projection.runtimeRequests.filter((request) => request.status === "pending");
  const questions = pending.filter((request) => request.kind === "user_input");
  if (!questions.length && !pending.some((request) => isApproval(request.kind))) return;
  const requestIds = pending.map((request) => request.id);
  const wait = (reason?: string) => ({
    delivery: { requestIds, timing: "afterAnswer" as const, ...(reason && { reason }) },
    interrupt: undefined,
  });
  if (pending.length !== questions.length)
    return wait("Another request needs the owner. No interruption.");
  if (command.forkQuestionTiming === "afterAnswer") return wait();
  const live = questions.filter((request) => request.responseCapability.type !== "message");
  const delivery = { requestIds, timing: "now" as const };
  if (!live.length) return { delivery, interrupt: undefined };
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
    return wait("The provider cannot safely resume this question.");
  return { delivery, interrupt: { run, question } };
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
