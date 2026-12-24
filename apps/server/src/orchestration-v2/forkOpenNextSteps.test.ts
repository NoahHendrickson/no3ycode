// Fork test — see `.fork/customizations.yaml#fork-next-steps` and `#fork-lead-clears-cards`.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EnvironmentId,
  EventId,
  MessageId,
  NodeId,
  ProjectId,
  ProviderSessionId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import type {
  OrchestrationV2ConversationMessage,
  OrchestrationV2RunStatus,
  OrchestrationV2RuntimeRequest,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { forkOfferDismissedTag, forkOffersOnShell } from "@t3tools/shared/forkNextSteps";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as McpSchema from "effect/ai/McpSchema";
import * as McpServer from "effect/ai/McpServer";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import * as McpHttpServer from "../mcp/McpHttpServer.ts";
import * as McpInvocationContext from "../mcp/McpInvocationContext.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import { withForkNextStepsNote } from "./forkNextStepsNote.ts";
import { readForkWaitingCards } from "./forkWaitingCards.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ProviderSessionManager from "./ProviderSessionManager.ts";
import * as RuntimeRequestService from "./RuntimeRequestService.ts";
import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import * as ThreadManagementService from "./ThreadManagementService.ts";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";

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
  const thread = (
    settledAt: DateTime.Utc | null,
    tags: ReadonlyArray<string> = [tag],
    pullRequests: ReadonlyArray<ThreadPullRequestLink> = [],
  ) =>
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
        pullRequests,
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
    about?: ThreadId,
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
          ...(about !== undefined && { about }),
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

const codex = ProviderDriverKind.make("codex");
const layerOrchestrator = Layer.mergeAll(
  layerTest,
  ProviderReplayHarness.layerWithRegistry(
    { name: "lead-clears-cards" },
    ProviderAdapterRegistry.layerFromAdapters([
      {
        instanceId: providerInstanceId,
        driver: codex,
        getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
        planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
        openSession: () => Effect.die("No provider process needed"),
      } as ProviderAdapter.ProviderAdapter["Service"],
    ]),
    { databaseLayer: SqlitePersistence.layerMemory, runEffectWorker: false },
  ),
);
/** The orchestrator behind the service the tool dispatches through; its caller is mid-turn. */
const layerThreads = Layer.effect(
  ThreadManagementService.ThreadManagementService,
  Effect.gen(function* () {
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    const store = yield* ProjectionStore.ProjectionStoreV2;
    return yield* Effect.service(ThreadManagementService.ThreadManagementService).pipe(
      Effect.provide(
        Layer.mock(ThreadManagementService.ThreadManagementService)({
          dispatch: orchestrator.dispatch as never,
          getThreadShell: ((id: ThreadId) =>
            store
              .getThreadShell(id)
              .pipe(
                Effect.map((shell) => shell && { ...shell, activeRunId: RunId.make("run:caller") }),
              )) as never,
        }),
      ),
    );
  }),
);
const layerTool = McpHttpServer.layerMessageToolkit.pipe(
  Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
  Layer.provideMerge(layerThreads),
  Layer.provide(NodeCrypto.layer),
  Layer.provideMerge(layerOrchestrator),
);

const update = Effect.fnUntraced(function* (
  callerId: ThreadId,
  input: {
    readonly cards?: ReadonlyArray<{ readonly key: string; readonly because: string }>;
    readonly show?: ReadonlyArray<string>;
  },
) {
  const server = yield* McpServer.McpServer;
  const result = yield* server.callTool({ name: "clear_waiting_cards", arguments: input }).pipe(
    Effect.provideService(McpInvocationContext.McpInvocationContext, {
      environmentId: EnvironmentId.make("environment"),
      requestNamespace: "lead",
      thread: { threadId: callerId, providerSessionId: "lead", providerInstanceId },
      client: undefined,
      issuedAt: 0,
      capabilities: new Set(["orchestration"] as const),
      forkProjectLead: true,
    }),
    Effect.provideService(
      McpSchema.McpServerClient,
      McpSchema.McpServerClient.of({
        clientId: 1,
        protocolVersion: "2025-06-18",
        clientCapabilities: {},
        clientInfo: { name: "lead", version: "1" },
        initializePayload: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "lead", version: "1" },
        },
        getClient: Effect.die("unused"),
      }),
    ),
  );
  const [content] = result.content;
  return content?.type === "text" ? content.text : "";
});

const clear = (
  callerId: ThreadId,
  ...cards: ReadonlyArray<{ readonly key: string; readonly because: string }>
) => update(callerId, { cards });

/** A pending request on `threadId`: a question, or an approval. */
const ask = Effect.fnUntraced(function* (
  threadId: ThreadId,
  name: string,
  kind: OrchestrationV2RuntimeRequest["kind"],
  capability: "live" | "message",
  driver = codex,
) {
  const store = yield* ProjectionStore.ProjectionStoreV2;
  const now = yield* DateTime.now;
  const requestId = RuntimeRequestId.make(`request:${name}`);
  const nodeId = NodeId.make(`node:${name}`);
  const event = (id: string) => ({ id: EventId.make(`${id}:${name}`), threadId, occurredAt: now });
  yield* store.apply({
    ...event("request"),
    type: "runtime-request.updated",
    payload: {
      id: requestId,
      nodeId,
      providerTurnId: null,
      nativeRequestRef: { driver, nativeId: name, strength: "strong" },
      kind,
      status: "pending",
      responseCapability:
        capability === "live"
          ? { type: "live", providerSessionId: ProviderSessionId.make("session:asks") }
          : { type: "message" },
      createdAt: now,
      resolvedAt: null,
    },
  });
  yield* store.apply({
    ...event("node"),
    type: "node.updated",
    payload: {
      id: nodeId,
      threadId,
      runId: null,
      parentNodeId: null,
      rootNodeId: nodeId,
      kind: "user_input_request",
      status: "waiting",
      countsForRun: false,
      providerThreadId: null,
      providerTurnId: null,
      nativeItemRef: null,
      runtimeRequestId: requestId,
      checkpointScopeId: null,
      startedAt: now,
      completedAt: null,
    },
  });
  yield* store.apply({
    ...event("item"),
    type: "turn-item.updated",
    payload: {
      id: TurnItemId.make(`item:${name}`),
      threadId,
      runId: null,
      nodeId,
      providerThreadId: null,
      providerTurnId: null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal: 1_000,
      status: "waiting",
      title: null,
      startedAt: now,
      completedAt: null,
      updatedAt: now,
      type: "user_input_request",
      requestId,
      questions: [
        {
          id: "pick",
          header: "Pick",
          question: `Which ${name}?`,
          options: [{ label: "Blue", description: "Blue" }],
        },
      ],
    },
  });
  return requestId;
});

it.layer(layerTool)("a lead clearing its project's cards", (it) => {
  const project = Effect.fnUntraced(function* (name: string) {
    const lead = yield* offeringThread(`${name}-lead`, "bot");
    yield* lead.thread(null, ["bot", "sprint"]);
    yield* lead.run(1, "completed");
    const work = yield* offeringThread(`${name}-work`, `bot-work:${lead.threadId}`);
    yield* work.run(1, "completed");
    const cards = readForkWaitingCards(lead.store, lead.threadId).pipe(
      Effect.map((open) => open ?? []),
    );
    return { lead, work, cards };
  });

  it.effect("clears its own next steps and a thread's, and nothing outside its project", () =>
    Effect.gen(function* () {
      const { lead, work, cards } = yield* project("steps");
      const other = yield* project("other");
      const open = yield* cards;
      assert.deepEqual(open.map(({ thread }) => thread.id).toSorted(), [
        lead.threadId,
        work.threadId,
      ]);
      const [foreign] = yield* other.cards;
      assert.ok(foreign);
      assert.match(
        yield* clear(lead.threadId, { key: foreign.key, because: "It merged." }),
        /not open, nothing to clear/u,
      );
      assert.match(
        yield* clear(work.threadId, { key: foreign.key, because: "It merged." }),
        /Only a project's lead/u,
      );
      assert.lengthOf(yield* other.cards, 2);

      const told = yield* clear(
        lead.threadId,
        ...open.map(({ key }) => ({ key, because: "It merged." })),
      );
      assert.lengthOf(told.match(/cleared\./gu) ?? [], 2);
      assert.deepEqual(yield* cards, []);
      assert.deepEqual([yield* lead.open, yield* work.open], [[], []]);
      // A click that raced the clear is still the owner's message, and the agent learns of it.
      yield* work.turn(2, "running", { text: "Merge 1" });
      assert.match(
        yield* clear(lead.threadId, { key: open[0]?.key ?? "", because: "It merged." }),
        /not open, nothing to clear/u,
      );
    }),
  );

  it.effect("judges its own next steps by the thread they are about", () =>
    Effect.gen(function* () {
      const { lead, work, cards } = yield* project("about");
      yield* lead.turn(2, "running");
      yield* lead.offer(2, [], undefined, undefined, work.threadId);
      yield* lead.run(2, "completed");
      const shell = yield* lead.store.getThreadShell(lead.threadId);
      assert.deepEqual(
        forkOffersOnShell(shell!).map(({ about }) => about),
        [work.threadId, undefined],
      );
      yield* work.turn(3, "completed");
      // Its own open PR, then one it only links to and that one's stack.
      const link = (
        number: number,
        source: "created" | "agent" | "stack",
        state: "open" | "merged",
      ) => ({
        host: "github.com",
        repository: "acme/app",
        number,
        url: `https://github.com/acme/app/pull/${number}`,
        source,
        linkedAt: DateTime.formatIso(work.at(0)),
        snapshot: {
          state,
          title: `PR ${number}`,
          headBranch: `pr-${number}`,
          baseBranch: "main",
          isDraft: false,
          updatedAt: null,
          syncedAt: DateTime.formatIso(work.at(0)),
        },
        stack: null,
      });
      yield* work.thread(null, undefined, [
        link(1, "created", "open"),
        link(2, "agent", "merged"),
        link(3, "stack", "merged"),
      ]);
      const own = (yield* cards).filter(({ thread }) => thread.id === lead.threadId);
      const { title } = (yield* lead.store.getThreadShell(work.threadId))!;
      assert.deepEqual(
        own.map(({ about, facts }) => [
          about,
          facts.pullRequests.map(({ number }) => number),
          facts.workedSince,
        ]),
        [
          [undefined, [], false],
          [title, [1], true],
        ],
      );
    }),
  );

  it.effect("withdraws a thread's question without answering it, and never an approval", () =>
    Effect.gen(function* () {
      const { lead, cards } = yield* project("asks");
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const sql = yield* SqlClient.SqlClient;
      const asks = Effect.fnUntraced(function* (
        name: string,
        kind: OrchestrationV2RuntimeRequest["kind"],
        capability: "live" | "message",
        driver = codex,
      ) {
        const { threadId } = yield* offeringThread(`asks-${name}`, `bot-work:${lead.threadId}`);
        return { threadId, requestId: yield* ask(threadId, name, kind, capability, driver) };
      });
      const live = yield* asks("live", "user_input", "live");
      const later = yield* asks("later", "user_input", "message");
      const form = yield* asks("form", "user_input", "live", ProviderDriverKind.make("opencode"));
      yield* asks("command", "command", "live");
      // An approval on the same thread doesn't hide its question.
      yield* ask(later.threadId, "behind", "command", "live");
      yield* asks("permission", "permission", "live");
      const listed = (yield* cards).filter(({ kind }) => kind === "question");
      // The lead can bring a form back, never clear it.
      const kept = listed.find(({ id }) => id === form.requestId);
      assert.ok(kept);
      const refused = yield* clear(lead.threadId, { key: kept.key, because: "Outdated." });
      assert.include(refused, "not cleared");
      const questions = listed.filter((card) => card !== kept);
      assert.deepEqual(questions.map(({ id }) => id).toSorted(), [later.requestId, live.requestId]);

      const because = "The owner dropped the colors.";
      const told = yield* clear(lead.threadId, ...questions.map(({ key }) => ({ key, because })));
      assert.lengthOf(told.match(/cleared\./gu) ?? [], 2, told);
      assert.lengthOf(told.match(/tell it with t3_thread_send/gu) ?? [], 1);
      for (const { threadId, requestId } of [live, later]) {
        const { request, item } = yield* lead.store.getRuntimeResponseContext(threadId, requestId);
        // What clients hand a half-typed answer back on.
        assert.equal(request?.status, "cancelled");
        assert.equal(request?.decision, "cancel");
        assert.isUndefined(request?.answers);
        assert.equal(item?.status, "cancelled");
        assert.isTrue(item?.type === "user_input_request" && item.questionAnswer === undefined);
      }
      // The waiting turn gets the notice where its answer would go.
      const responses = yield* sql<{ readonly payload_json: string }>`
        SELECT payload_json FROM orchestration_v2_effect_outbox
        WHERE thread_id IN (${live.threadId}, ${later.threadId})`;
      assert.lengthOf(responses, 1);
      const response = JSON.parse(responses[0]?.payload_json ?? "");
      assert.include(response.answers.pick, because);
      assert.notProperty(response, "decision");
      // The adapter gets it although the request is cancelled, or that turn would wait forever.
      const delivered: Array<unknown> = [];
      const layerRespond = Layer.fresh(RuntimeRequestService.layer).pipe(
        Layer.provide(
          Layer.mock(ProviderSessionManager.ProviderSessionManagerV2)({
            get: () =>
              Effect.succeedSome({
                respondToRuntimeRequest: (input: unknown) =>
                  Effect.sync(() => void delivered.push(input)),
              } as never),
          }),
        ),
      );
      yield* RuntimeRequestService.RuntimeRequestServiceV2.pipe(
        Effect.flatMap((service) => service.respond({ ...response, threadId: live.threadId })),
        Effect.provide(layerRespond),
      );
      assert.deepEqual(delivered, [{ requestId: live.requestId, answers: response.answers }]);
      // As with the owner's Dismiss, no turn starts where none was waiting.
      const { messages } = yield* lead.store.getThreadProjection(later.threadId);
      assert.lengthOf(messages, 1);

      // The owner's answer lost the race: refused, and told why.
      const late = yield* orchestrator
        .dispatch({
          type: "runtime-request.respond",
          commandId: CommandId.make("late-answer"),
          ...live,
          answers: { pick: "Blue" },
        })
        .pipe(Effect.flip);
      assert.include(String(late.cause), "cleared before your answer arrived");
    }),
  );

  it.effect("hides a card after a day without closing it, until the lead shows it again", () =>
    Effect.gen(function* () {
      const { lead, work, cards } = yield* project("day");
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const requestId = yield* ask(work.threadId, "day", "user_input", "message");
      const note = withForkNextStepsNote(
        lead.store,
        lead.threadId,
        { id: MessageId.make("message:new"), role: "user", text: "Hello" },
        "Hello",
      );
      const hidden = cards.pipe(Effect.map((open) => open.filter((card) => card.hidden)));
      yield* TestClock.adjust("23 hours");
      assert.deepEqual(yield* hidden, []);
      assert.notInclude(yield* note, "Hidden from this chat");

      yield* TestClock.adjust("2 hours");
      const gone = yield* hidden;
      assert.lengthOf(gone, 3);
      assert.match(
        yield* note,
        /\[T3 Code: Hidden from this chat .*still open:\n- \w+: yours, next steps, 24h old/u,
      );
      const question = gone.find(({ kind }) => kind === "question");
      assert.ok(question);
      const shell = yield* lead.store.getThreadShell(work.threadId);
      assert.equal(shell?.pendingRuntimeRequest?.id, requestId);

      const shown = yield* update(lead.threadId, { show: [question.key, "nope"] });
      assert.include(shown, `${question.key}: back in your chat for a day.`);
      assert.include(shown, "nope: not open");
      assert.deepEqual(
        (yield* cards).filter((card) => !card.hidden).map(({ key }) => key),
        [question.key],
      );
      assert.match(yield* update(lead.threadId, { show: [question.key] }), /already in your chat/u);
      assert.match(yield* update(lead.threadId, { show: ["all"] }), /all: 2 hidden here/u);
      assert.deepEqual(yield* hidden, []);
      yield* TestClock.adjust("24 hours");
      assert.lengthOf(yield* hidden, 3);

      // Hidden from the lead's chat, its own thread still takes the answer.
      yield* orchestrator.dispatch({
        type: "runtime-request.respond",
        commandId: CommandId.make("answer-hidden"),
        threadId: work.threadId,
        requestId,
        answers: { pick: "Blue" },
      });
      const { request } = yield* lead.store.getRuntimeResponseContext(work.threadId, requestId);
      assert.equal(request?.status, "resolved");
      assert.lengthOf(yield* cards, 2);
    }),
  );

  it.effect("lists the project's cards with each message, for the lead only", () =>
    Effect.gen(function* () {
      const { lead, work } = yield* project("list");
      // Past the turns the threads have run, so the question is their latest news.
      yield* TestClock.adjust("1 minute");
      yield* ask(work.threadId, "color", "user_input", "message");
      const told = (threadId: ThreadId) =>
        withForkNextStepsNote(
          lead.store,
          threadId,
          { id: MessageId.make("message:new"), role: "user", text: "and the tab?" },
          "and the tab?",
        );
      const note = yield* told(lead.threadId);
      assert.match(note, /: yours, next steps, new: "Merge 1" \/ "Leave 1"/u);
      assert.match(note, /: "list-work", next steps, new: /u);
      assert.match(note, /: "list-work", question, new: "Which color\?" "Blue"/u);
      assert.include(note, "clear_waiting_cards");
      assert.notInclude(yield* told(work.threadId), "clear_waiting_cards");
      assert.lengthOf(yield* lead.open, 1);

      // Past the first dozen a card loses its details, never its key.
      for (let index = 0; index < 13; index++) {
        const { run } = yield* offeringThread(`list-${index}`, `bot-work:${lead.threadId}`);
        yield* run(1, "completed");
      }
      const long = yield* told(lead.threadId);
      assert.match(long, /: yours, next steps, new: "Merge 1"/u);
      assert.match(long, /\n- \w+: "list-\w+", [a-z ]+, new\n/u);
    }),
  );
});
