/**
 * Fork-owned — see `.fork/customizations.yaml#fork-bot-work-reports`.
 */
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import {
  CommandId,
  EnvironmentId,
  EventId,
  MessageId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2DomainEvent,
  OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  FORK_BOT_WORK_NOTE_PREFIX,
  FORK_BOT_WORK_REPORT_PREFIX,
} from "@t3tools/shared/forkBotTags";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import { ServerEnvironment } from "../environment/ServerEnvironment.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import * as EffectOutbox from "./EffectOutbox.ts";
import * as ForkBotWorkReports from "./forkBotWorkReports.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";

export const instanceId = ProviderInstanceId.make("codex");
const modelSelection = { instanceId, model: "gpt-5.1-codex" };
const adapter = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
  openSession: () => Effect.die("No provider process needed"),
} as ProviderAdapter.ProviderAdapter["Service"];
const layerDatabase = SqlitePersistence.layerMemory;
export const layerTest = Layer.mergeAll(
  Layer.mock(ServerEnvironment)({ getEnvironmentId: Effect.succeed(EnvironmentId.make("worker")) }),
  layerDatabase,
  ProjectionStore.layer.pipe(Layer.provide(layerDatabase), Layer.provide(NodeCrypto.layerDigest)),
  EffectOutbox.layer.pipe(Layer.provide(layerDatabase)),
  ProviderReplayHarness.layerWithRegistry(
    { name: "fork-bot-work-reports" },
    ProviderAdapterRegistry.layerFromAdapters([adapter]),
    { databaseLayer: layerDatabase, runEffectWorker: false },
  ),
);

const projectId = ProjectId.make("project:bots");
/** Reports, as against the quiet notices of turns the owner watched. */
const LOUD_PREFIXES = [FORK_BOT_WORK_REPORT_PREFIX, FORK_BOT_WORK_NOTE_PREFIX];

/** Threads, messages and settled runs for the reactor to hear about. */
export const harness = Effect.fnUntraced(function* (now: DateTime.Utc) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const create = (threadId: ThreadId, title: string, tag: string) =>
    Effect.gen(function* () {
      yield* orchestrator.dispatch({
        type: "thread.create",
        commandId: CommandId.make(`create:${threadId}`),
        threadId,
        projectId,
        title,
        modelSelection,
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: null,
        worktreePath: null,
        createdBy: "user",
        creationSource: "web",
      });
      yield* orchestrator.dispatch({
        type: "thread.tag.set",
        commandId: CommandId.make(`tag:${threadId}`),
        threadId,
        tag,
        tagged: true,
      });
    });
  const send = (threadId: ThreadId, key: string, createdBy: "user" | "agent") =>
    orchestrator.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make(`send:${key}`),
      threadId,
      messageId: MessageId.make(`message:${key}`),
      text: key,
      attachments: [],
      dispatchMode: { type: "queue_after_active" },
      createdBy,
      creationSource: createdBy === "user" ? "web" : "mcp",
    });
  const runFor = (threadId: ThreadId, key: string) =>
    projections
      .getThreadRecords(threadId, ["runs"])
      .pipe(Effect.map(({ runs }) => runs.find((run) => run.userMessageId === `message:${key}`)!));
  const settled = (run: OrchestrationV2Run, status: "completed" | "failed", completedAt = now) =>
    ({
      id: EventId.make(`event:${run.id}:${status}`),
      type: "run.updated",
      threadId: run.threadId,
      runId: run.id,
      occurredAt: completedAt,
      payload: { ...run, status, completedAt },
    }) satisfies OrchestrationV2DomainEvent;
  const reportsOf = (botId: ThreadId) =>
    projections.getThreadRecords(botId, ["messages", "runs"]).pipe(
      Effect.map(({ messages, runs }) =>
        messages
          .filter((message) => LOUD_PREFIXES.some((prefix) => message.id.startsWith(prefix)))
          .map((message) => ({
            message,
            status: runs.find((run) => run.userMessageId === message.id)?.status,
          })),
      ),
    );

  return { create, send, runFor, settled, reportsOf };
});

/** A sprint per child, so no queued notice covers another child's report. */
export const restartHarness = Effect.fnUntraced(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const reactor = yield* ForkBotWorkReports.ForkBotWorkReports;
  const { create, send, runFor, settled, reportsOf } = yield* harness(yield* DateTime.now);
  /** A PR-watch wake, as PullRequestWatchService queues it. */
  const wake = (threadId: ThreadId, key: string) =>
    Effect.gen(function* () {
      yield* orchestrator.dispatch({
        type: "message.dispatch",
        commandId: CommandId.make(`send:${key}`),
        threadId,
        messageId: MessageId.make(`message:${key}`),
        text: "#7: checks failed",
        attachments: [],
        dispatchMode: { type: "queue_after_active" },
        createdBy: "agent",
        creationSource: "server",
        notification: {
          source: {
            kind: "monitor",
            pullRequest: {
              host: "github.com",
              repository: "owner/repo",
              number: 7,
              watchStartedAt: DateTime.formatIso(yield* DateTime.now),
              headSha: null,
            },
          },
          outcome: "completed",
          summary: "#7: checks failed",
        },
      });
    });
  /** A sprint with one child whose turn `key` (an agent's, a wake's or the owner's) is queued,
      and its run. */
  const child = (key: string, by: "agent" | "wake" | "owner" = "agent") =>
    Effect.gen(function* () {
      const sprintId = ThreadId.make(`thread:sprint-${key}`);
      const workId = ThreadId.make(`thread:${key}`);
      yield* create(sprintId, `Sprint ${key}`, "bot");
      yield* create(workId, `Work ${key}`, `bot-work:${sprintId}`);
      yield* by === "wake"
        ? wake(workId, key)
        : send(workId, key, by === "owner" ? "user" : "agent");
      return { sprintId, workId, run: yield* runFor(workId, key) };
    });
  /** Settled as the projection records it, but never heard: the server stopped first. */
  const settleUnheard = (run: OrchestrationV2Run, status: "completed" | "failed" = "completed") =>
    Effect.gen(function* () {
      const event = settled(run, status, yield* DateTime.now);
      yield* projections.apply(event);
      return event;
    });
  const keysOf = (sprintId: ThreadId) =>
    reportsOf(sprintId).pipe(Effect.map((all) => all.map((report) => String(report.message.id))));
  return { orchestrator, reactor, child, settleUnheard, keysOf };
});
