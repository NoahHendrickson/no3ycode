import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EventId,
  MessageId,
  NodeId,
  ProjectId,
  ProviderThreadId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { FORK_COORDINATOR_TAG } from "@t3tools/shared/forkBotTags";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import * as EventSink from "./EventSink.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";

const completionText = "Delegated tasks completed";
const driver = ProviderDriverKind.make("codex");
const instanceId = ProviderInstanceId.make("codex");
const modelSelection = { instanceId, model: "gpt-5.4" };
const layer = ProviderReplayHarness.layerWithRegistry(
  { name: "fork-completion-wording" },
  ProviderAdapterRegistry.layerSingle({
    instanceId,
    driver,
    getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
    planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" }),
    openSession: () => Effect.die("Completion wording never starts a provider session."),
  }),
  { runEffectWorker: false },
);

it.effect.each([false, true])(
  "words a completion wake for the parent it wakes (coordinator: %s)",
  (coordinator) =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const sink = yield* EventSink.EventSinkV2;
      const threadId = ThreadId.make("thread:parent");
      const providerThreadId = ProviderThreadId.make("provider-thread:parent");
      const runId = RunId.make("run:parent");
      const taskId = NodeId.make("node:child");
      const rootNodeId = NodeId.make("node:parent");
      const messageId = MessageId.make("message:completion");
      const generation = 1;
      const now = yield* DateTime.now;

      yield* orchestrator.dispatch({
        type: "thread.create",
        createdBy: "user",
        creationSource: "web",
        commandId: CommandId.make("command:create"),
        threadId,
        projectId: ProjectId.make("project:completion"),
        title: threadId,
        modelSelection,
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: null,
        worktreePath: null,
      });
      yield* sink.write({
        events: [
          {
            id: EventId.make(`event:seed-provider-thread:${threadId}`),
            type: "provider-thread.updated",
            threadId,
            driver,
            providerInstanceId: instanceId,
            occurredAt: now,
            payload: {
              id: providerThreadId,
              driver,
              providerInstanceId: instanceId,
              providerSessionId: null,
              appThreadId: threadId,
              ownerNodeId: rootNodeId,
              nativeThreadRef: {
                driver,
                nativeId: `native:${threadId}`,
                strength: "strong",
              },
              nativeConversationHeadRef: null,
              status: "active",
              firstRunOrdinal: 1,
              lastRunOrdinal: 1,
              handoffIds: [],
              forkedFrom: null,
              createdAt: now,
              updatedAt: now,
            },
          },
          {
            id: EventId.make("event:run"),
            type: "run.created",
            threadId,
            runId,
            occurredAt: now,
            payload: {
              id: runId,
              threadId,
              ordinal: 1,
              providerInstanceId: instanceId,
              modelSelection,
              providerThreadId,
              userMessageId: MessageId.make("message:user"),
              rootNodeId,
              activeAttemptId: null,
              status: "running",
              requestedAt: now,
              startedAt: now,
              completedAt: null,
              checkpointId: null,
              contextHandoffId: null,
              delegatedCompletion: {
                disposition: "open",
                nextGeneration: 2,
                delivery: { generation, messageId, taskIds: [taskId] },
              },
            },
          },
          {
            id: EventId.make("event:task"),
            type: "subagent.updated",
            threadId,
            runId,
            nodeId: taskId,
            occurredAt: now,
            payload: {
              id: taskId,
              threadId,
              runId,
              parentNodeId: rootNodeId,
              origin: "app_owned",
              createdBy: "agent",
              driver,
              providerInstanceId: instanceId,
              providerThreadId: null,
              childThreadId: null,
              nativeTaskRef: null,
              prompt: "Inspect the delivered ownership edge.",
              title: null,
              model: null,
              completionWake: "always",
              completionDelivery: { state: "claimed", observedByRunId: null },
              status: "completed",
              result: "child finished",
              startedAt: now,
              completedAt: now,
              updatedAt: now,
            },
          },
        ],
      });

      if (coordinator) {
        yield* orchestrator.dispatch({
          type: "thread.tag.set",
          commandId: CommandId.make(`completion-wording-tag:${coordinator}`),
          threadId,
          tag: FORK_COORDINATOR_TAG,
          tagged: true,
        });
      }
      yield* orchestrator.dispatch({
        type: "message.dispatch",
        createdBy: "agent",
        creationSource: "server",
        commandId: CommandId.make(`completion-wording-wake:${coordinator}`),
        threadId,
        messageId,
        text: completionText,
        attachments: [],
        modelSelection,
        dispatchMode: { type: "queue_after_active" },
        delegatedCompletion: {
          parentRunId: runId,
          generation,
          taskIds: [taskId],
        },
      });
      const message = (yield* orchestrator.getThreadProjection(threadId)).messages.find(
        (row) => row.id === messageId,
      );
      const result = `Delegated task [completed] (…${taskId.slice(-4)}):\nchild finished`;
      assert.equal(
        message?.text,
        coordinator
          ? `${result}\n\nIf a child only did what the owner answered on its card (nothing failed, nothing new), reply exactly "Nothing to report."; otherwise check the result, continue the task and summarize what matters for the owner, including any failures.`
          : result,
      );
    }).pipe(Effect.provide(layer), Effect.scoped),
);
