// Fork test — see `.fork/customizations.yaml#fork-next-steps`.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  EventId,
  MessageId,
  NodeId,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2RunStatus,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  RunId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

const layerTest = ProjectionStore.layer.pipe(
  Layer.provideMerge(SqlitePersistence.layerMemory),
  Layer.provide(NodeCrypto.layerDigest),
);
const providerInstanceId = ProviderInstanceId.make("codex");
const modelSelection = { instanceId: providerInstanceId, model: "gpt-5.4" };
const wake = {
  createdBy: "agent",
  notification: { source: { kind: "command" }, outcome: "completed", summary: "Tests passed" },
} as const;

/** A tagged thread whose first turn, still running, offered next steps. */
const offeringThread = Effect.fnUntraced(function* (
  name: string,
  tag = "bot-work:lead",
  prompt: Partial<OrchestrationV2ConversationMessage> = {},
) {
  const store = yield* ProjectionStore.ProjectionStoreV2;
  const start = yield* DateTime.now;
  const at = (seconds: number) => DateTime.add(start, { seconds });
  const threadId = ThreadId.make(`thread:${name}`);
  const runIdOf = (ordinal: number) => RunId.make(`run:${name}:${ordinal}`);
  let events = 0;
  const event = (seconds: number) => ({
    id: EventId.make(`event:${name}:${++events}`),
    threadId,
    occurredAt: at(seconds),
  });
  const thread = (settledAt: DateTime.Utc | null) =>
    store.apply({
      ...event(0),
      type: settledAt === null ? "thread.created" : "thread.metadata-updated",
      payload: {
        createdBy: "user",
        creationSource: "web",
        id: threadId,
        projectId: ProjectId.make("project:next-steps"),
        title: name,
        providerInstanceId,
        modelSelection,
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: null,
        worktreePath: null,
        activeProviderThreadId: null,
        lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
        forkedFrom: null,
        tags: [tag],
        createdAt: start,
        updatedAt: start,
        archivedAt: null,
        settledOverride: settledAt === null ? null : "settled",
        settledAt,
        lastVisitedAt: null,
        deletedAt: null,
      },
    });
  const message = (
    id: string,
    ordinal: number,
    seconds: number,
    fields: Partial<OrchestrationV2ConversationMessage> = {},
  ) =>
    store.apply({
      ...event(seconds),
      type: "message.updated",
      payload: {
        id: MessageId.make(`message:${name}:${id}`),
        threadId,
        runId: runIdOf(ordinal),
        nodeId: null,
        role: "user",
        text: "Go on",
        attachments: [],
        streaming: false,
        createdBy: "user",
        creationSource: "web",
        createdAt: at(seconds),
        updatedAt: at(seconds),
        ...fields,
      },
    });
  const run = (ordinal: number, status: OrchestrationV2RunStatus, started = true) =>
    store.apply({
      ...event(ordinal * 10),
      type: "run.updated",
      runId: runIdOf(ordinal),
      nodeId: NodeId.make(`node:${name}:${ordinal}`),
      driver: ProviderDriverKind.make("codex"),
      providerInstanceId,
      payload: {
        id: runIdOf(ordinal),
        threadId,
        ordinal,
        providerInstanceId,
        modelSelection,
        providerThreadId: null,
        userMessageId: MessageId.make(`message:${name}:${ordinal}`),
        rootNodeId: NodeId.make(`node:${name}:${ordinal}`),
        activeAttemptId: null,
        status,
        requestedAt: at(ordinal * 10),
        startedAt: started ? at(ordinal * 10) : null,
        completedAt: status === "running" || status === "queued" ? null : at(ordinal * 10 + 9),
        checkpointId: null,
        contextHandoffId: null,
      },
    });
  const turn = Effect.fnUntraced(function* (
    ordinal: number,
    status: OrchestrationV2RunStatus,
    fields: Partial<OrchestrationV2ConversationMessage> = {},
    started = true,
  ) {
    yield* message(String(ordinal), ordinal, ordinal * 10, fields);
    yield* run(ordinal, status, started);
  });
  const offer = (ordinal: number) =>
    store.apply({
      ...event(ordinal * 10 + 5),
      type: "turn-item.updated",
      runId: runIdOf(ordinal),
      payload: {
        id: TurnItemId.make(`item:${name}:${ordinal}`),
        threadId,
        runId: runIdOf(ordinal),
        nodeId: null,
        providerThreadId: null,
        providerTurnId: null,
        nativeItemRef: null,
        parentItemId: null,
        ordinal: ordinal * 100,
        status: "completed",
        title: null,
        startedAt: at(ordinal * 10 + 5),
        completedAt: at(ordinal * 10 + 5),
        updatedAt: at(ordinal * 10 + 5),
        type: "dynamic_tool",
        toolName: "mcp__t3-code__offer_next_steps",
        input: {
          steps: [
            { label: "Merge it", button: "Merge", risky: true },
            { label: "Leave it open", button: "Wait" },
          ],
        },
        output: {},
      },
    });
  /** The turn whose offer is open, by its place; null for none. */
  const open = store.getThreadShell(threadId).pipe(
    Effect.map((shell) => {
      const runId = shell?.forkNextSteps?.runId;
      return runId === undefined ? null : Number(runId.split(":").at(-1));
    }),
  );
  yield* thread(null);
  yield* turn(1, "running", prompt);
  yield* offer(1);
  return { store, threadId, at, thread, message, run, turn, offer, open };
});

it.layer(layerTest)("a thread's open next steps", (it) => {
  it.effect("opens once the offering turn completes, only on a lead or one of its threads", () =>
    Effect.gen(function* () {
      const { store, threadId, thread, at, run, open } = yield* offeringThread("opens");
      assert.isNull(yield* open);
      yield* run(1, "completed");
      assert.equal(yield* open, 1);
      const listed = (yield* store.getShellSnapshot()).threads.find(({ id }) => id === threadId);
      assert.deepEqual(
        listed?.forkNextSteps?.steps.map((step) => step.button),
        ["Merge", "Wait"],
      );
      yield* thread(at(30));
      assert.isNull(yield* open);

      // A thread no one has written to yet.
      const woken = yield* offeringThread("woken", "bot", wake);
      yield* woken.run(1, "completed");
      assert.equal(yield* woken.open, 1);
      const interrupted = yield* offeringThread("interrupted");
      yield* interrupted.run(1, "interrupted");
      assert.isNull(yield* interrupted.open);
      const plain = yield* offeringThread("plain", "other");
      yield* plain.run(1, "completed");
      assert.isNull(yield* plain.open);
    }),
  );

  it.effect("stays open through wakes, idle compactions and messages taken back", () =>
    Effect.gen(function* () {
      const { run, turn, offer, open } = yield* offeringThread("stays");
      yield* run(1, "completed");
      for (let ordinal = 2; ordinal <= 14; ordinal++) yield* turn(ordinal, "completed", wake);
      assert.equal(yield* open, 1);
      yield* turn(15, "completed", {
        createdBy: "agent",
        text: "/compact",
        idleCompaction: "onReturn",
      });
      yield* turn(16, "cancelled", {}, false);
      assert.equal(yield* open, 1);
      yield* turn(17, "running");
      assert.isNull(yield* open);
      yield* run(17, "rolled_back");
      assert.equal(yield* open, 1);
      // A newer offer takes its place, until its own turn is rewound.
      yield* turn(18, "running", wake);
      yield* offer(18);
      yield* run(18, "completed");
      assert.equal(yield* open, 18);
      yield* run(18, "rolled_back");
      assert.equal(yield* open, 1);
    }),
  );

  it.effect("closes on any message: queued, steered in, or the lead's own, however it ends", () =>
    Effect.gen(function* () {
      const queued = yield* offeringThread("queued");
      yield* queued.run(1, "completed");
      yield* queued.turn(2, "queued", {}, false);
      assert.isNull(yield* queued.open);

      const lead = yield* offeringThread("lead");
      yield* lead.run(1, "completed");
      yield* lead.turn(2, "interrupted", { createdBy: "agent" });
      assert.isNull(yield* lead.open);

      // Sent into a wake's turn, or into the offering turn itself after the offer.
      const steered = yield* offeringThread("steered");
      yield* steered.run(1, "completed");
      yield* steered.turn(2, "running", wake);
      assert.equal(yield* steered.open, 1);
      yield* steered.message("steer", 2, 22);
      assert.isNull(yield* steered.open);
      const late = yield* offeringThread("late");
      yield* late.message("steer", 1, 17);
      yield* late.run(1, "completed");
      assert.isNull(yield* late.open);
    }),
  );
});
