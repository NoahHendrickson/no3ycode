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
import { forkOfferDismissedTag, forkOffersOnShell } from "@t3tools/shared/forkNextSteps";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { withForkNextStepsNote } from "./forkNextStepsNote.ts";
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
  const thread = (settledAt: DateTime.Utc | null, tags: ReadonlyArray<string> = [tag]) =>
    store.apply({
      type: events === 0 ? "thread.created" : "thread.metadata-updated",
      ...event(0),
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
        tags,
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
  /** Offers "Merge n" and "Leave n" in turn n; `close` is null in a call from before it existed. */
  const offer = (
    ordinal: number,
    close: ReadonlyArray<string> | null = [],
    labels = [`Merge ${ordinal}`, `Leave ${ordinal}`],
    itemOrdinal = ordinal * 100,
  ) =>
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
        ordinal: itemOrdinal,
        status: "completed",
        title: null,
        startedAt: at(ordinal * 10 + 5),
        completedAt: at(ordinal * 10 + 5),
        updatedAt: at(ordinal * 10 + 5),
        type: "dynamic_tool",
        toolName: "mcp__t3-code__offer_next_steps",
        input: {
          steps: labels.map((label) => ({ label, button: label.slice(0, 5) })),
          ...(close !== null && { close }),
        },
        output: {},
      },
    });
  /** The turns whose offers are open, newest first. */
  const open = store
    .getThreadShell(threadId)
    .pipe(
      Effect.map((shell) =>
        (shell === null ? [] : forkOffersOnShell(shell)).map(({ runId }) =>
          Number(runId.split(":").at(-1)),
        ),
      ),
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
      assert.deepEqual(yield* open, []);
      yield* run(1, "completed");
      assert.deepEqual(yield* open, [1]);
      const listed = (yield* store.getShellSnapshot()).threads.find(({ id }) => id === threadId);
      assert.deepEqual(
        listed?.forkNextSteps?.steps.map((step) => step.label),
        ["Merge 1", "Leave 1"],
      );
      yield* thread(at(30));
      assert.deepEqual(yield* open, []);

      const interrupted = yield* offeringThread("interrupted");
      yield* interrupted.run(1, "interrupted");
      assert.deepEqual(yield* interrupted.open, []);
      const plain = yield* offeringThread("plain", "other");
      yield* plain.run(1, "completed");
      assert.deepEqual(yield* plain.open, []);
    }),
  );

  it.effect("stays open through other messages, until one says a step word for word", () =>
    Effect.gen(function* () {
      const { run, turn, message, open } = yield* offeringThread("stays");
      yield* run(1, "completed");
      yield* turn(2, "completed", { text: "Show merged PRs in the tab too" });
      yield* turn(3, "completed", { createdBy: "agent", text: "Update your branch" });
      yield* turn(4, "completed", { ...wake, text: "Merge 1" });
      yield* turn(5, "cancelled", { text: "Merge 1" }, false);
      assert.deepEqual(yield* open, [1]);
      yield* turn(6, "queued", { text: " Merge 1\n" }, false);
      assert.deepEqual(yield* open, []);
      yield* run(6, "rolled_back");
      assert.deepEqual(yield* open, [1]);

      // Sent into a running turn.
      yield* turn(7, "running", wake);
      yield* message("steer", 7, 72, { text: "Leave 1" });
      assert.deepEqual(yield* open, []);
    }),
  );

  it.effect("keeps offers about different things open together, until the agent closes one", () =>
    Effect.gen(function* () {
      const { run, turn, offer, open } = yield* offeringThread("together");
      yield* run(1, "completed");
      yield* turn(2, "running");
      yield* offer(2);
      // A turn that offers again corrected itself.
      yield* offer(2, [], ["Merge two", "Leave two"]);
      yield* run(2, "completed");
      assert.deepEqual(yield* open, [2, 1]);
      yield* turn(3, "running", { text: "ship the first one" });
      // A new provider session numbers its items from the start again.
      yield* offer(3, ["Merge 1"], [], 1);
      yield* run(3, "completed");
      assert.deepEqual(yield* open, [2]);
      yield* run(3, "rolled_back");
      assert.deepEqual(yield* open, [2, 1]);
    }),
  );

  it.effect("goes when its owner dismisses it, and comes back when they undo that", () =>
    Effect.gen(function* () {
      const { store, threadId, thread, run, open } = yield* offeringThread("dismissed");
      yield* run(1, "completed");
      const id = (yield* store.getThreadShell(threadId))?.forkNextSteps?.id ?? "";
      yield* thread(null, ["bot-work:lead", forkOfferDismissedTag(id)]);
      assert.deepEqual(yield* open, []);
      yield* thread(null);
      assert.deepEqual(yield* open, [1]);
    }),
  );

  it.effect("never opens an offer from before calls said what they close", () =>
    Effect.gen(function* () {
      const { run, turn, offer, open } = yield* offeringThread("legacy");
      yield* run(1, "completed");
      yield* turn(2, "running");
      yield* offer(2, null);
      yield* run(2, "completed");
      assert.deepEqual(yield* open, [1]);
    }),
  );

  it.effect("tells the agent what a message picks, and what it leaves open", () =>
    Effect.gen(function* () {
      const { store, threadId, run, turn, offer } = yield* offeringThread("told");
      yield* run(1, "completed");
      yield* turn(2, "running");
      yield* offer(2);
      yield* run(2, "completed");
      yield* turn(3, "running", { text: "Merge 1" });
      const told = (text: string) =>
        withForkNextStepsNote(
          store,
          threadId,
          { id: MessageId.make("message:told:3"), role: "user", text },
          text,
        );
      assert.match(
        yield* told("Merge 1"),
        /^Merge 1\n\n\[T3 Code: This message picks .*"Merge 1", "Leave 1"\. .* still open .*"Merge 2"/u,
      );
      assert.match(yield* told("and the tab?"), /still open .*"Merge 2", "Leave 2"; "Merge 1"/u);
      assert.equal(yield* told("/compact"), "/compact");
      // Continue sends no text, and gets its instruction only while there is none.
      assert.equal(yield* told(""), "");
    }),
  );
});
