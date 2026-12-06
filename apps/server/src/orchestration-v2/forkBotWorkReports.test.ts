/**
 * Fork-owned — see `.fork/customizations.yaml#fork-bot-work-reports`.
 */
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EventId,
  MessageId,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2Notification,
  type OrchestrationV2Run,
  NodeId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderSessionId,
  ProviderThreadId,
  ProviderTurnId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import {
  FORK_BOT_WORK_NOTE_PREFIX,
  FORK_BOT_WORK_REPORT_PREFIX,
} from "@t3tools/shared/forkBotTags";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { CodexProviderCapabilitiesV2 } from "./Adapters/CodexAdapterV2.ts";
import * as EffectOutbox from "./EffectOutbox.ts";
import * as ForkBotWorkReports from "./forkBotWorkReports.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ProviderReplayHarness from "./testkit/ProviderReplayHarness.ts";

const instanceId = ProviderInstanceId.make("codex");
const modelSelection = { instanceId, model: "gpt-5.1-codex" };
const adapter = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  getCapabilities: () => Effect.succeed(CodexProviderCapabilitiesV2),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
  openSession: () => Effect.die("No provider process needed"),
} as ProviderAdapter.ProviderAdapterV2["Service"];
const layerDatabase = SqlitePersistence.layerMemory;
const layerTest = Layer.mergeAll(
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
const harness = Effect.fnUntraced(function* (now: DateTime.Utc) {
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

it.effect(
  "tells a bot when its work settles a turn or waits on someone, once per queued notice",
  () =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const reactor = yield* ForkBotWorkReports.ForkBotWorkReports;
      const botId = ThreadId.make("thread:bot");
      const workId = ThreadId.make("thread:work");
      const ownerWorkId = ThreadId.make("thread:owner-work");
      const now = yield* DateTime.now;

      const { create, send, runFor, settled, reportsOf } = yield* harness(now);
      const reports = reportsOf(botId);

      yield* create(botId, "Scout", "bot");
      // The owner is mid-chat with the bot, so its notices queue behind that turn.
      yield* send(botId, "owner-chat", "user");
      yield* create(workId, "Fix the flaky test", `bot-work:${botId}`);
      yield* send(workId, "bot-launch", "agent");
      yield* create(ownerWorkId, "Fix the flaky test", `bot-work:${botId}`);
      yield* send(ownerWorkId, "owner-follow-up", "user");
      const botRun = yield* runFor(workId, "bot-launch");
      const ownerRun = yield* runFor(ownerWorkId, "owner-follow-up");

      // A turn the owner watched from the thread still reaches the bot, quietly.
      yield* reactor.handle(settled(ownerRun, "completed"));
      yield* orchestrator.dispatch({
        type: "thread.visit",
        commandId: CommandId.make("visit-work"),
        threadId: ownerWorkId,
        visitedAt: DateTime.formatIso(now),
      });
      yield* TestClock.adjust(ForkBotWorkReports.FORK_BOT_OWNER_WATCH_GRACE);
      assert.lengthOf(yield* reports, 0);
      const seen = (yield* projections.getThreadRecords(botId, ["messages"])).messages.filter(
        (message) => message.id.startsWith("message:fork-bot-work-seen:"),
      );
      assert.lengthOf(seen, 1);
      assert.include(seen[0]?.text, 'reply with exactly "Nothing to report."');
      // The owner's chat keeps the bot busy, so this quiet notice waits behind it and sweeps: it
      // stands for later reports too, so it sends the bot to all of its threads.
      assert.include(seen[0]?.text, "Your other threads may have changed too");
      assert.equal(seen[0]?.notification?.summary, "Fix the flaky test finished while you watched");

      // An archived bot is asleep.
      yield* orchestrator.dispatch({
        type: "thread.archive",
        commandId: CommandId.make("archive-bot"),
        threadId: botId,
      });
      yield* reactor.handle(settled(botRun, "completed"));
      assert.lengthOf(yield* reports, 0);
      yield* orchestrator.dispatch({
        type: "thread.unarchive",
        commandId: CommandId.make("unarchive-bot"),
        threadId: botId,
      });

      // A queued quiet notice tells the bot to say nothing, so it never covers a real report.
      yield* reactor.handle(settled(botRun, "completed"));
      yield* reactor.handle(settled(botRun, "completed"));
      const [first] = yield* reports;
      assert.lengthOf(yield* reports, 1);
      assert.equal(first?.status, "queued");
      assert.include(first?.message.text, `Work report: your thread "Fix the flaky test"`);
      assert.include(first?.message.text, "not from your owner");
      assert.deepEqual(first?.message.notification, {
        source: { kind: "system", forkWorkReport: { threadId: workId } },
        outcome: "updated",
        summary: "Fix the flaky test finished",
        detail: first!.message.text,
      });
      assert.equal(first?.message.createdBy, "agent");

      const question = {
        id: EventId.make("event:question"),
        type: "runtime-request.updated",
        threadId: workId,
        runId: botRun.id,
        occurredAt: now,
        payload: {
          id: RuntimeRequestId.make("request:question"),
          nodeId: botRun.rootNodeId!,
          providerTurnId: null,
          nativeRequestRef: null,
          kind: "user_input",
          status: "pending",
          responseCapability: {
            type: "live",
            providerSessionId: ProviderSessionId.make("session:work"),
          },
          createdAt: now,
          resolvedAt: null,
        },
      } satisfies OrchestrationV2DomainEvent;
      // The queued notice already sends the bot to look at all of its work, so a later finished
      // turn adds nothing; a failure and someone waiting on an answer are always said outright.
      const otherId = ThreadId.make("thread:other-work");
      yield* create(otherId, "Tidy the docs", `bot-work:${botId}`);
      yield* send(otherId, "other-launch", "agent");
      yield* reactor.handle(settled(yield* runFor(otherId, "other-launch"), "completed"));
      assert.lengthOf(yield* reports, 1);
      yield* reactor.handle(settled(botRun, "failed"));
      assert.lengthOf(yield* reports, 2);
      const failure = (yield* reports).find((report) => report.message.id !== first!.message.id);
      assert.equal(failure?.status, "queued");
      assert.include(
        failure?.message.text,
        `Work report: your thread "Fix the flaky test" (${workId}) failed its latest turn`,
      );
      assert.equal(failure?.message.notification?.outcome, "failed");
      yield* reactor.handle(question);
      const second = (yield* reports).find(
        (report) =>
          report.message.id !== first!.message.id && report.message.id !== failure!.message.id,
      );
      assert.equal(second?.status, "queued");
      assert.include(second?.message.text, "requestId request:question");
      assert.equal(second?.message.notification?.summary, "Fix the flaky test has a question");
      assert.deepEqual(second?.message.notification?.source, {
        kind: "system",
        forkWorkReport: {
          threadId: workId,
          request: { id: RuntimeRequestId.make("request:question"), kind: "question" },
        },
      });
      yield* reactor.handle({
        ...question,
        id: EventId.make("event:approval"),
        payload: {
          ...question.payload,
          id: RuntimeRequestId.make("request:approval"),
          kind: "command",
        },
      });
      const approval = (yield* reports).find(
        (report) => report.message.notification?.summary === "Fix the flaky test needs an approval",
      );
      assert.deepEqual(approval?.message.notification?.source, {
        kind: "system",
        forkWorkReport: {
          threadId: workId,
          request: { id: RuntimeRequestId.make("request:approval"), kind: "approval" },
        },
      });

      // An owner turn that settles after they left the thread reports once the grace is up.
      const { runs: botRuns } = yield* projections.getThreadRecords(botId, ["runs"]);
      for (const notice of [first!, failure!, second!, approval!]) {
        yield* orchestrator.dispatch({
          type: "queued-run.cancel",
          commandId: CommandId.make(`cancel:${notice.message.id}`),
          threadId: botId,
          runId: botRuns.find((run) => run.userMessageId === notice.message.id)!.id,
        });
      }
      yield* reactor.handle(settled(ownerRun, "failed", yield* DateTime.now));
      assert.lengthOf(yield* reports, 4);
      yield* TestClock.adjust(ForkBotWorkReports.FORK_BOT_OWNER_WATCH_GRACE);
      const third = (yield* reports).find(
        (report) =>
          report.message.id !== failure!.message.id &&
          report.message.notification?.summary === "Fix the flaky test failed",
      );
      assert.equal(third?.status, "queued");
    }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it.effect(
  "hands a sprint each settled turn's last reply, and sends it to its other threads only after waiting",
  () =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const reactor = yield* ForkBotWorkReports.ForkBotWorkReports;
      const now = yield* DateTime.now;
      const { create, send, runFor, settled, reportsOf } = yield* harness(now);
      const sprintId = ThreadId.make("thread:sprint");
      const reports = reportsOf(sprintId);
      const reply = (run: OrchestrationV2Run, key: string, text: string, at = now) =>
        projections.apply({
          id: EventId.make(`event:reply:${key}`),
          type: "message.updated",
          threadId: run.threadId,
          runId: run.id,
          occurredAt: now,
          payload: {
            id: MessageId.make(`message:reply:${key}`),
            threadId: run.threadId,
            runId: run.id,
            nodeId: null,
            role: "assistant",
            text,
            attachments: [],
            streaming: false,
            createdBy: "agent",
            creationSource: "server",
            createdAt: at,
            updatedAt: at,
          },
        });

      yield* create(sprintId, "Composer sprint", "sprint");
      yield* orchestrator.dispatch({
        type: "thread.tag.set",
        commandId: CommandId.make("tag:sprint-bot"),
        threadId: sprintId,
        tag: "bot",
        tagged: true,
      });
      const work = (key: string) => ThreadId.make(`thread:${key}`);
      for (const key of ["chips", "rows", "tabs"]) {
        yield* create(work(key), `Fix the ${key}`, `bot-work:${sprintId}`);
        yield* send(work(key), `launch-${key}`, "agent");
      }
      const chips = yield* runFor(work("chips"), "launch-chips");
      yield* reply(chips, "chips-progress", "Looking at the chip styles.");
      yield* reply(
        chips,
        "chips-final",
        // A reply quoting the sweep line is not the notice sending the sprint to its other threads.
        "Opened PR #12. Checks are running.\nYour other threads may have changed too.",
        DateTime.add(now, { seconds: 1 }),
      );

      // An idle sprint gets the reply, nothing about DIGEST.md, and no sweep of its other threads.
      yield* reactor.handle(settled(chips, "completed"));
      const [first] = yield* reports;
      assert.include(
        first?.message.text,
        "Its last reply:\n\n> Opened PR #12. Checks are running.",
      );
      assert.include(first?.message.text, "only if that does not tell you what happened");
      // Its id says it stands for no other thread, whatever its quoted reply says.
      assert.isTrue(first?.message.id.startsWith(FORK_BOT_WORK_NOTE_PREFIX));
      assert.notInclude(first?.message.text, "Looking at the chip styles.");
      assert.notInclude(first?.message.text, "DIGEST.md");
      assert.notInclude(
        first?.message.text.replace(/^>.*$/gmu, ""),
        "Your other threads may have changed too",
      );

      // That notice waits now, so the next one goes out on its own and sends the sprint to the rest.
      const rows = yield* runFor(work("rows"), "launch-rows");
      yield* reply(
        rows,
        "rows-final",
        "x".repeat(ForkBotWorkReports.FORK_BOT_REPORT_REPLY_CHARS + 10),
      );
      yield* reactor.handle(settled(rows, "failed"));
      const second = (yield* reports).find((report) => report.message.id !== first!.message.id);
      assert.include(second?.message.text, "failed its latest turn");
      assert.include(second?.message.text, "cut after 1500 characters");
      assert.include(second?.message.text, "this notice waited behind another turn");
      assert.isTrue(second?.message.id.startsWith(FORK_BOT_WORK_REPORT_PREFIX));

      // Which covers a third: the sprint is already sent to look at every thread.
      const tabs = yield* runFor(work("tabs"), "launch-tabs");
      yield* reactor.handle(settled(tabs, "completed"));
      assert.lengthOf(yield* reports, 2);
    }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it.effect(
  "reports each finished stretch of a thread's work once: never a turn a newer one speaks for, nor one whose own work still runs",
  () =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const reactor = yield* ForkBotWorkReports.ForkBotWorkReports;
      const now = yield* DateTime.now;
      const { create, send, runFor, settled, reportsOf } = yield* harness(now);
      const sprintId = ThreadId.make("thread:sprint");
      const reports = reportsOf(sprintId);
      const keysOf = (threadId: ThreadId) =>
        reports.pipe(
          Effect.map((all) =>
            all
              .filter((report) => {
                const source = report.message.notification?.source;
                return source?.kind === "system" && source.forkWorkReport?.threadId === threadId;
              })
              // The key: whether a notice sweeps (its prefix) is the coverage test's concern.
              .map((report) => report.message.id.replace(/^message:fork-bot-work-[a-z-]+:/u, "")),
          ),
        );
      // Projected as well as heard, as the stream delivers it after commit.
      const settle = (run: OrchestrationV2Run, status: "completed" | "failed" | "cancelled") =>
        Effect.gen(function* () {
          const event = {
            ...settled(run, "completed"),
            payload: { ...run, status, completedAt: now },
          };
          yield* projections.apply(event);
          yield* reactor.handle(event);
        });
      yield* create(sprintId, "Composer sprint", "sprint");
      yield* orchestrator.dispatch({
        type: "thread.tag.set",
        commandId: CommandId.make("tag:sprint-bot"),
        threadId: sprintId,
        tag: "bot",
        tagged: true,
      });

      // The 00:12 case: the owner's turn waits out its grace while the thread's PR-watch wakes
      // settle and report, so by then a newer turn already speaks for the thread.
      const ui = ThreadId.make("thread:ui");
      yield* create(ui, "Coordinator UI", `bot-work:${sprintId}`);
      yield* send(ui, "ui-owner", "user");
      yield* send(ui, "ui-watch", "agent");
      yield* settle(yield* runFor(ui, "ui-owner"), "completed");
      const watch = yield* runFor(ui, "ui-watch");
      yield* settle(watch, "completed");
      yield* TestClock.adjust(ForkBotWorkReports.FORK_BOT_OWNER_WATCH_GRACE);
      assert.deepEqual(yield* keysOf(ui), [`${ui}:${watch.id}:completed`]);

      // A turn with a newer one still queued waits for it; that one stopping lets it go.
      const rows = ThreadId.make("thread:rows");
      yield* create(rows, "Fix the rows", `bot-work:${sprintId}`);
      yield* send(rows, "rows-first", "agent");
      yield* send(rows, "rows-next", "agent");
      const first = yield* runFor(rows, "rows-first");
      yield* settle(first, "completed");
      assert.lengthOf(yield* keysOf(rows), 0);
      yield* settle(yield* runFor(rows, "rows-next"), "cancelled");
      assert.deepEqual(yield* keysOf(rows), [`${rows}:${first.id}:completed`]);

      // The sprint has read those, so a later report is not folded into them.
      for (const run of (yield* projections.getThreadRecords(sprintId, ["runs"], {
        runStatuses: ["queued"],
      })).runs) {
        yield* orchestrator.dispatch({
          type: "queued-run.cancel",
          commandId: CommandId.make(`cancel:${run.id}`),
          threadId: sprintId,
          runId: run.id,
        });
      }

      // A turn that ends while its own review runs ("sol round 1 running") waits for the review.
      const chips = ThreadId.make("thread:chips");
      yield* create(chips, "Fix the chips", `bot-work:${sprintId}`);
      yield* send(chips, "chips-launch", "agent");
      const chipsRun = yield* runFor(chips, "chips-launch");
      const review = {
        id: TurnItemId.make("item:chips-review"),
        threadId: chips,
        runId: chipsRun.id,
        nodeId: chipsRun.rootNodeId,
        providerThreadId: ProviderThreadId.make("provider-thread:chips"),
        providerTurnId: ProviderTurnId.make("provider-turn:chips"),
        nativeItemRef: null,
        parentItemId: null,
        ordinal: 1,
        status: "running",
        title: null,
        startedAt: now,
        completedAt: null,
        updatedAt: now,
        type: "subagent",
        subagentId: NodeId.make("subagent:chips-review"),
        origin: "app_owned",
        driver: ProviderDriverKind.make("codex"),
        providerInstanceId: instanceId,
        childThreadId: null,
        prompt: "Review the change",
        result: null,
      } as const;
      const reviewUpdate = (status: "running" | "completed") =>
        ({
          id: EventId.make(`event:chips-review:${status}`),
          type: "turn-item.updated",
          threadId: chips,
          runId: chipsRun.id,
          occurredAt: now,
          payload: { ...review, status, ...(status === "completed" ? { completedAt: now } : {}) },
        }) satisfies OrchestrationV2DomainEvent;
      yield* projections.apply(reviewUpdate("running"));
      yield* settle(chipsRun, "completed");
      assert.lengthOf(yield* keysOf(chips), 0);
      yield* projections.apply(reviewUpdate("completed"));
      yield* reactor.handle(reviewUpdate("completed"));
      assert.lengthOf(yield* keysOf(chips), 1);
      for (const run of (yield* projections.getThreadRecords(sprintId, ["runs"], {
        runStatuses: ["queued"],
      })).runs) {
        yield* orchestrator.dispatch({
          type: "queued-run.cancel",
          commandId: CommandId.make(`cancel-again:${run.id}`),
          threadId: sprintId,
          runId: run.id,
        });
      }
      const firstChips = yield* keysOf(chips);
      // The owner's turn ends first; the next one ends while its review runs, so it is held, and
      // the owner's report, late from its grace, must not take that hold.
      yield* send(chips, "chips-owner", "user");
      yield* send(chips, "chips-next", "agent");
      yield* settle(yield* runFor(chips, "chips-owner"), "completed");
      const nextRun = yield* runFor(chips, "chips-next");
      yield* projections.apply({
        ...reviewUpdate("running"),
        payload: { ...review, runId: nextRun.id, nodeId: nextRun.rootNodeId },
      });
      yield* settle(nextRun, "completed");
      // A later turn queues before the grace ends, so the owner's turn still has one pending.
      yield* send(chips, "chips-later", "agent");
      yield* TestClock.adjust(ForkBotWorkReports.FORK_BOT_OWNER_WATCH_GRACE);
      assert.deepEqual(yield* keysOf(chips), firstChips);
      // That one stopping lets the hold go, and the review still running keeps it.
      yield* settle(yield* runFor(chips, "chips-later"), "cancelled");
      assert.deepEqual(yield* keysOf(chips), firstChips);
      const reviewDone = {
        ...reviewUpdate("completed"),
        payload: {
          ...review,
          runId: nextRun.id,
          nodeId: nextRun.rootNodeId,
          status: "completed",
          completedAt: now,
        },
      } satisfies OrchestrationV2DomainEvent;
      yield* projections.apply(reviewDone);
      yield* reactor.handle(reviewDone);
      assert.deepEqual(yield* keysOf(chips), [...firstChips, `${chips}:${nextRun.id}:completed`]);
    }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it.effect(
  "keeps a thread's own wakes quiet until they stop, but a merge or a failure reports at once",
  () =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const reactor = yield* ForkBotWorkReports.ForkBotWorkReports;
      const now = yield* DateTime.now;
      const { create, runFor, settled, reportsOf } = yield* harness(now);
      const sprintId = ThreadId.make("thread:sprint");
      yield* create(sprintId, "Composer sprint", "sprint");
      yield* orchestrator.dispatch({
        type: "thread.tag.set",
        commandId: CommandId.make("tag:sprint-bot"),
        threadId: sprintId,
        tag: "bot",
        tagged: true,
      });
      const ci = ThreadId.make("thread:ci");
      yield* create(ci, "Babysit the PR", `bot-work:${sprintId}`);
      // Which of the thread's turns reported, by the key each notice's id ends with.
      const reported = (keys: ReadonlyArray<string>) =>
        Effect.gen(function* () {
          const ids = (yield* reportsOf(sprintId)).map((report) => String(report.message.id));
          const runs = yield* Effect.forEach(keys, (key) => runFor(ci, key));
          return keys.filter((_, index) => ids.some((id) => id.includes(`:${runs[index]!.id}:`)));
        });
      const all = ["check-1", "check-2", "check-3", "merged"];
      // A PR-watch wake, as PullRequestWatchService queues it.
      const wake = (key: string, watchEnded = false) =>
        orchestrator.dispatch({
          type: "message.dispatch",
          commandId: CommandId.make(`send:${key}`),
          threadId: ci,
          messageId: MessageId.make(`message:${key}`),
          text: key,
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
                watchStartedAt: DateTime.formatIso(now),
                headSha: null,
                ...(watchEnded ? { watchEnded } : {}),
              },
            },
            outcome: "completed",
            summary: watchEnded ? "#7: merged, stopped watching" : "#7: checks failed",
          },
        });
      const settle = (run: OrchestrationV2Run, status: "completed" | "failed") =>
        Effect.gen(function* () {
          const event = settled(run, status);
          yield* projections.apply(event);
          yield* reactor.handle(event);
        });

      // A fix-and-recheck loop: each wake turn waits; the newer one speaks for the older.
      yield* wake("check-1");
      yield* settle(yield* runFor(ci, "check-1"), "completed");
      yield* TestClock.adjust("10 minutes");
      assert.lengthOf(yield* reportsOf(sprintId), 0);
      yield* wake("check-2");
      yield* settle(yield* runFor(ci, "check-2"), "completed");
      yield* TestClock.adjust("10 minutes");
      assert.lengthOf(yield* reportsOf(sprintId), 0);
      yield* TestClock.adjust("10 minutes");
      assert.deepEqual(yield* reported(["check-1", "check-2"]), ["check-2"]);

      // A failed wake turn is news at once.
      yield* wake("check-3");
      yield* settle(yield* runFor(ci, "check-3"), "failed");
      assert.deepEqual(yield* reported(["check-1", "check-2", "check-3"]), ["check-2", "check-3"]);

      // So is the wake that ends the watch: the PR merged or closed. The sprint has read the
      // queued notices, so this one is not folded into them.
      for (const run of (yield* projections.getThreadRecords(sprintId, ["runs"], {
        runStatuses: ["queued"],
      })).runs) {
        yield* orchestrator.dispatch({
          type: "queued-run.cancel",
          commandId: CommandId.make(`cancel:${run.id}`),
          threadId: sprintId,
          runId: run.id,
        });
      }
      yield* wake("merged", true);
      yield* settle(yield* runFor(ci, "merged"), "completed");
      assert.deepEqual(yield* reported(all), ["check-2", "check-3", "merged"]);
    }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it.effect("carries a thread's offer of next steps until someone answers it", () =>
  Effect.gen(function* () {
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const reactor = yield* ForkBotWorkReports.ForkBotWorkReports;
    const now = yield* DateTime.now;
    const { create, send, runFor, settled, reportsOf } = yield* harness(now);
    const botId = ThreadId.make("thread:bot");
    const workId = ThreadId.make("thread:work");
    const steps = [
      { label: "Update the snapshots", button: "Update" },
      { label: "Merge #12 anyway", button: "Merge", risky: true },
    ];
    const offered = {
      id: TurnItemId.make("item:offer"),
      offeredAt: DateTime.formatIso(now),
      steps,
    };
    const settle = Effect.fnUntraced(function* (key: string) {
      const event = settled(yield* runFor(workId, key), "completed");
      yield* projections.apply(event);
      yield* reactor.handle(event);
      return (yield* reportsOf(botId)).find(({ message }) => message.id.includes(event.runId));
    });
    const stepsIn = (report: Effect.Success<ReturnType<typeof settle>>) => {
      const source = report?.message.notification?.source;
      return source?.kind === "system" ? source.forkWorkReport?.nextSteps : undefined;
    };

    yield* create(botId, "Scout", "bot");
    yield* send(botId, "owner-chat", "user");
    const otherId = ThreadId.make("thread:other-work");
    yield* create(otherId, "Tidy the docs", `bot-work:${botId}`);
    yield* send(otherId, "other-launch", "agent");
    yield* reactor.handle(settled(yield* runFor(otherId, "other-launch"), "completed"));
    assert.lengthOf(yield* reportsOf(botId), 1);

    yield* create(workId, "Tighten the header", `bot-work:${botId}`);
    yield* send(workId, "launch", "agent");
    const launch = yield* runFor(workId, "launch");
    yield* projections.apply({
      id: EventId.make("event:offer"),
      type: "turn-item.updated",
      threadId: workId,
      runId: launch.id,
      occurredAt: now,
      payload: {
        id: offered.id,
        threadId: workId,
        runId: launch.id,
        nodeId: null,
        providerThreadId: null,
        providerTurnId: null,
        nativeItemRef: null,
        parentItemId: null,
        ordinal: 900,
        status: "completed",
        title: null,
        startedAt: now,
        completedAt: now,
        updatedAt: now,
        type: "dynamic_tool",
        toolName: "mcp__t3-code__offer_next_steps",
        input: { steps },
      },
    });
    // The queued notice about other work would cover a plain finished turn, never an offer.
    const first = yield* settle("launch");
    assert.deepEqual(stepsIn(first), offered);
    assert.include(first?.message.text, '"Update the snapshots", "Merge #12 anyway"');

    const cancelQueued = Effect.gen(function* () {
      const { runs } = yield* projections.getThreadRecords(botId, ["runs"]);
      for (const run of runs.filter(({ status }) => status === "queued")) {
        yield* orchestrator.dispatch({
          type: "queued-run.cancel",
          commandId: CommandId.make(`cancel:${run.id}`),
          threadId: botId,
          runId: run.id,
        });
      }
    });
    // A check's wake answers nothing, so the offer is still open in its report.
    yield* cancelQueued;
    yield* orchestrator.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make("send:wake"),
      threadId: workId,
      messageId: MessageId.make("message:wake"),
      text: "wake",
      notification: { source: { kind: "monitor" }, outcome: "updated", summary: "Checks passed" },
      attachments: [],
      dispatchMode: { type: "queue_after_active" },
      createdBy: "agent",
      creationSource: "server",
    });
    yield* settle("wake");
    yield* TestClock.adjust("20 minutes");
    const wakeRun = yield* runFor(workId, "wake");
    const second = (yield* reportsOf(botId)).find(({ message }) => message.id.includes(wakeRun.id));
    assert.deepEqual(stepsIn(second), offered);

    // The lead telling the thread what to do settles it, and the queued notice about the wake
    // does not cover the report that says so.
    yield* send(workId, "told", "agent");
    const third = yield* settle("told");
    assert.isDefined(third);
    assert.isUndefined(stepsIn(third));
  }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it("tells who started a turn, naming each notice that is the thread's own work", () => {
  const pullRequest = {
    host: "github.com",
    repository: "owner/repo",
    number: 7,
    watchStartedAt: "2026-11-29T00:00:00.000Z",
    headSha: null,
  };
  const notice = (source: OrchestrationV2Notification["source"]) => ({
    createdBy: "agent" as const,
    notification: { source, outcome: "completed" as const, summary: "notice" },
  });
  const start = ForkBotWorkReports.forkBotTurnStart;
  for (const [message, expected] of [
    [{ createdBy: "user" as const }, { by: "owner", endsWatch: false }],
    [{ createdBy: "agent" as const }, { by: "other", endsWatch: false }],
    [
      { createdBy: "agent" as const, idleCompaction: "onReturn" as const },
      { by: "compaction", endsWatch: false },
    ],
    // A PR check or comment, a native subagent or background command finishing: check-ins.
    [notice({ kind: "monitor", pullRequest }), { by: "wake", endsWatch: false }],
    [
      notice({ kind: "monitor", pullRequest: { ...pullRequest, watchEnded: true } }),
      { by: "wake", endsWatch: true },
    ],
    [notice({ kind: "subagent" }), { by: "wake", endsWatch: false }],
    [notice({ kind: "command" }), { by: "wake", endsWatch: false }],
    [notice({ kind: "background_task" }), { by: "wake", endsWatch: false }],
    // ProviderContinuationService sends delegated tasks' results with no notification.
    [
      {
        createdBy: "agent" as const,
        delegatedCompletion: {
          parentRunId: "run:thread:ci:ordinal:1" as never,
          generation: 1,
          taskIds: [],
        },
      },
      { by: "wake", endsWatch: false },
    ],
    // A delegated task's question and a restart resuming the turn are news.
    [notice({ kind: "delegated_task", taskIds: [] }), { by: "other", endsWatch: false }],
    [notice({ kind: "system" }), { by: "other", endsWatch: false }],
  ] as const) {
    assert.deepEqual(start(message), expected);
  }
});

it("names the bot a listed thread works for, never a subagent's or side chat's", () => {
  const botId = ThreadId.make("thread:bot");
  const lineage = { parentThreadId: null, relationshipToParent: null, rootThreadId: botId };
  const tags = [`bot-work:${botId}`];
  assert.equal(ForkBotWorkReports.forkBotWorkOwnerId({ tags, lineage }), botId);
  assert.isNull(ForkBotWorkReports.forkBotWorkOwnerId({ tags: [], lineage }));
  assert.isNull(
    ForkBotWorkReports.forkBotWorkOwnerId({
      tags,
      lineage: { ...lineage, parentThreadId: botId, relationshipToParent: "subagent" },
    }),
  );
  assert.isNull(
    ForkBotWorkReports.forkBotWorkOwnerId({ tags, lineage: { ...lineage, sideChat: true } }),
  );
});

/** A sprint per child, so no queued notice covers another child's report. */
const restartHarness = Effect.fnUntraced(function* () {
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

it.effect(
  "sends a sprint the report a restart lost, once, and never one it already has or an archived sprint's",
  () =>
    Effect.gen(function* () {
      const { orchestrator, reactor, child, settleUnheard, keysOf } = yield* restartHarness();
      const lost = yield* child("lost");
      const heard = yield* child("heard");
      const asleep = yield* child("asleep");
      const lostEvent = yield* settleUnheard(lost.run);
      const heardEvent = yield* settleUnheard(heard.run);
      yield* reactor.handle(heardEvent);
      const heardKeys = yield* keysOf(heard.sprintId);
      assert.lengthOf(heardKeys, 1);
      yield* settleUnheard(asleep.run);
      yield* orchestrator.dispatch({
        type: "thread.archive",
        commandId: CommandId.make("archive-asleep"),
        threadId: asleep.sprintId,
      });

      // The archived sprint's child never qualifies; the heard one is skipped before any send.
      assert.deepEqual(yield* reactor.resendMissed(), {
        qualified: 2,
        alreadyReported: 1,
        resent: 1,
      });
      // The id the live path gives a report to an idle sprint.
      const lostKeys = [`${FORK_BOT_WORK_NOTE_PREFIX}${lost.workId}:${lost.run.id}:completed`];
      assert.deepEqual(yield* keysOf(lost.sprintId), lostKeys);
      assert.deepEqual(yield* keysOf(heard.sprintId), heardKeys);
      assert.lengthOf(yield* keysOf(asleep.sprintId), 0);

      assert.deepEqual(yield* reactor.resendMissed(), {
        qualified: 2,
        alreadyReported: 2,
        resent: 0,
      });
      assert.deepEqual(yield* keysOf(lost.sprintId), lostKeys);
      // The live path hears the same turn afterwards: it already has its notice, so none is sent.
      yield* reactor.handle(lostEvent);
      assert.deepEqual(yield* keysOf(lost.sprintId), lostKeys);
    }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it.effect(
  "resends only turns that finished within a day, and waits out what is left of a wake's quiet spell",
  () =>
    Effect.gen(function* () {
      const { reactor, child, settleUnheard, keysOf } = yield* restartHarness();
      const old = yield* child("old");
      yield* settleUnheard(old.run);
      yield* TestClock.adjust("25 hours");

      const ci = yield* child("ci", "wake");
      yield* settleUnheard(ci.run);
      yield* TestClock.adjust("5 minutes");

      yield* reactor.resendMissed();
      assert.lengthOf(yield* keysOf(old.sprintId), 0);
      assert.lengthOf(yield* keysOf(ci.sprintId), 0);
      yield* TestClock.adjust("15 minutes");
      assert.lengthOf(yield* keysOf(ci.sprintId), 1);
      assert.lengthOf(yield* keysOf(old.sprintId), 0);
    }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it.effect("resends for a sprint that itself sat untouched for longer than the window", () =>
  Effect.gen(function* () {
    const { reactor, child, settleUnheard, keysOf } = yield* restartHarness();
    // Only recently updated threads are read, and a sprint whose report was lost was not updated.
    const idle = yield* child("idle-sprint");
    yield* TestClock.adjust("25 hours");
    yield* settleUnheard(idle.run);

    yield* reactor.resendMissed();
    assert.lengthOf(yield* keysOf(idle.sprintId), 1);
  }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it.effect(
  "sends one notice for an owner's turn the pass and the live path both judge, whatever each saw",
  () =>
    Effect.gen(function* () {
      const { orchestrator, reactor, child, settleUnheard } = yield* restartHarness();
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const turn = yield* child("both", "owner");
      // Finished just before the restart, and its event still reached the new stream: the live
      // path starts a whole grace late, the pass waits only what is left of it.
      const event = yield* settleUnheard(turn.run);
      yield* TestClock.adjust("5 seconds");
      yield* reactor.handle(event);
      yield* TestClock.adjust("5 seconds");
      yield* reactor.resendMissed();
      // The pass decides first and finds no visit; the owner opens the thread before the live
      // path decides, which would otherwise add a "watched" notice under its own command id.
      yield* TestClock.adjust("20 seconds");
      yield* orchestrator.dispatch({
        type: "thread.visit",
        commandId: CommandId.make("visit-both"),
        threadId: turn.workId,
        visitedAt: DateTime.formatIso(yield* DateTime.now),
      });
      yield* TestClock.adjust("5 seconds");
      const notices = (yield* projections.getThreadRecords(turn.sprintId, ["messages"])).messages
        .map((message) => String(message.id))
        .filter((id) => id.startsWith("message:fork-bot-work-"));
      assert.deepEqual(notices, [
        `message:fork-bot-work-note:${turn.workId}:${turn.run.id}:completed`,
      ]);
    }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it("picks each live bot's work threads whose latest turn settled in the window, the newest few", () => {
  const start = DateTime.makeUnsafe("2026-11-29T12:00:00.000Z");
  const at = (minutes: number) => DateTime.add(start, { minutes });
  const botId = ThreadId.make("thread:sprint");
  const work = (
    id: string,
    status: "completed" | "failed" | "running" | "interrupted",
    finishedAt: DateTime.Utc | null,
    bot = botId,
  ) => ({
    shell: {
      id: ThreadId.make(id),
      status,
      latestRunId: RunId.make(`run:${id}`),
      latestRunCompletedAt: finishedAt,
    },
    botId: bot,
  });
  const picked = ForkBotWorkReports.latestSettledTurns(
    [
      work("thread:late", "completed", at(30)),
      work("thread:too-old", "completed", at(-1)),
      work("thread:failed", "failed", at(10)),
      work("thread:running", "running", null),
      work("thread:stopped", "interrupted", at(20)),
      work("thread:asleep", "completed", at(25), ThreadId.make("thread:archived-sprint")),
      work("thread:first", "completed", at(0)),
      work("thread:mid", "completed", at(20)),
    ],
    new Set([botId]),
    start,
  );
  assert.deepEqual(
    picked.map((turn) => String(turn.threadId)),
    ["thread:first", "thread:failed", "thread:mid", "thread:late"],
  );
});

it.effect("sends at most the cap, counting only turns whose report is still missing", () =>
  Effect.gen(function* () {
    const { reactor, child, settleUnheard, keysOf } = yield* restartHarness();
    const limit = ForkBotWorkReports.FORK_BOT_RESEND_LIMIT;
    const sprints: Array<ThreadId> = [];
    // One more unreported turn than the cap, then a newer one that already has its notice.
    for (let index = 0; index <= limit; index++) {
      const { sprintId, run } = yield* child(`turn-${index}`);
      yield* settleUnheard(run);
      sprints.push(sprintId);
      yield* TestClock.adjust("1 minute");
    }
    const heard = yield* child("heard-last");
    yield* reactor.handle(yield* settleUnheard(heard.run));

    assert.deepEqual(yield* reactor.resendMissed(), {
      qualified: limit + 2,
      alreadyReported: 1,
      resent: limit,
    });
    const counts = yield* Effect.forEach(sprints, (sprintId) =>
      keysOf(sprintId).pipe(Effect.map((keys) => keys.length)),
    );
    // The reported turn took none of the cap: only the oldest missing one is left out.
    assert.deepEqual(counts, [0, ...Array(limit).fill(1)]);
  }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);
