/**
 * Fork-owned — see `.fork/customizations.yaml#fork-linked-work`.
 */
import { assert, it } from "@effect/vitest";
import { CommandId, EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ForkBotWorkReports from "./forkBotWorkReports.ts";

import { layerTest, harness, restartHarness } from "./forkBotWorkReports.testkit.ts";

it.effect("removes and adds back a member that was a coordinator, leaving its old tag alone", () =>
  Effect.gen(function* () {
    const { orchestrator, child } = yield* restartHarness();
    for (const scoped of [false, true]) {
      const { sprintId, workId } = yield* child(scoped ? "scoped" : "legacy");
      const membership = {
        type: "thread.project.set",
        threadId: workId,
        owner: { threadId: sprintId, environmentId: EnvironmentId.make("worker") },
      } as const;
      if (scoped) {
        yield* orchestrator.dispatch({
          ...membership,
          local: true,
          attached: false,
          commandId: CommandId.make("unlink"),
        });
        yield* orchestrator.dispatch({
          ...membership,
          attached: true,
          commandId: CommandId.make("link"),
        });
      }
      yield* orchestrator.dispatch({
        type: "thread.tag.set",
        threadId: workId,
        tag: "coordinator",
        tagged: true,
        commandId: CommandId.make(`old-tag:${workId}`),
      });
      yield* orchestrator.dispatch({
        ...membership,
        ...(scoped ? {} : { local: true as const }),
        attached: false,
        commandId: CommandId.make(`detach:${workId}`),
      });
      const shell = yield* orchestrator.getThreadShell(workId);
      assert.deepEqual(shell?.tags, ["coordinator"]);
      assert.isUndefined(shell?.forkWorkOwner);
      yield* orchestrator.dispatch({
        ...membership,
        attached: true,
        commandId: CommandId.make(`reattach:${workId}`),
      });
      const reattached = yield* orchestrator.getThreadShell(workId);
      assert.isTrue(reattached?.tags?.includes("coordinator"));
      assert.equal(reattached?.forkWorkOwner?.threadId, sprintId);
    }
  }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it.effect("does not wake a new owner about a turn completed before attachment", () =>
  Effect.gen(function* () {
    const { orchestrator, reactor, child, settleUnheard, keysOf } = yield* restartHarness();
    const work = yield* child("existing");
    yield* settleUnheard(work.run);
    yield* TestClock.adjust("1 second");
    const lead = yield* child("new-owner");
    yield* orchestrator.dispatch({
      type: "thread.tag.set",
      threadId: lead.sprintId,
      commandId: CommandId.make("project"),
      tag: "sprint",
      tagged: true,
    });
    for (const [index, [threadId, attached]] of (
      [
        [work.sprintId, false],
        [lead.sprintId, true],
        [work.sprintId, false],
      ] as const
    ).entries()) {
      const result = yield* Effect.result(
        orchestrator.dispatch({
          type: "thread.project.set",
          threadId: work.workId,
          owner: { threadId, environmentId: EnvironmentId.make("worker") },
          commandId: CommandId.make(`change:${threadId}:${attached}:${index}`),
          attached,
          local: true,
        }),
      );
      assert.equal(result._tag, index === 2 ? "Failure" : "Success");
    }
    assert.equal((yield* reactor.resendMissed()).resent, 0);
    assert.lengthOf(yield* keysOf(lead.sprintId), 0);
    assert.equal(
      (yield* orchestrator.getThreadShell(work.workId))?.forkWorkOwner?.threadId,
      lead.sprintId,
    );
  }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);

it.effect("recovers a linked turn on the lead once, only from its chosen machine", () =>
  Effect.gen(function* () {
    const { orchestrator, reactor, child, settleUnheard, keysOf } = yield* restartHarness();
    const { sprintId, workId, run } = yield* child("remote");
    const owner = { environmentId: EnvironmentId.make("laptop"), threadId: sprintId };
    yield* orchestrator.dispatch({
      type: "thread.tag.set",
      threadId: sprintId,
      commandId: CommandId.make("sprint"),
      tag: "sprint",
      tagged: true,
    });
    yield* orchestrator.dispatch({
      type: "thread.project.set",
      threadId: workId,
      owner: { ...owner, environmentId: EnvironmentId.make("box") },
      attached: false,
      local: true,
      commandId: CommandId.make("detach-local"),
    });
    yield* orchestrator.dispatch({
      type: "thread.project.set",
      threadId: workId,
      owner,
      attached: true,
      commandId: CommandId.make("attach-remote"),
    });
    yield* orchestrator.dispatch({
      type: "thread.project.track",
      commandId: CommandId.make("follow"),
      threadId: sprintId,
      source: { environmentId: EnvironmentId.make("box"), threadId: workId },
      attached: true,
    });
    yield* settleUnheard(run, "failed");
    const report = yield* reactor
      .feed(owner)
      .pipe(Stream.runHead, Effect.flatMap(Effect.fromOption));
    yield* reactor.receive(sprintId, EnvironmentId.make("other"), report);
    assert.lengthOf(yield* keysOf(sprintId), 0);
    const box = EnvironmentId.make("box");
    yield* reactor.receive(sprintId, box, report);
    yield* reactor.receive(sprintId, box, report);
    assert.lengthOf(yield* keysOf(sprintId), 1);
    const { reportsOf } = yield* harness(yield* DateTime.now);
    const message = (yield* reportsOf(sprintId))[0]!.message;
    assert.include(message.text, "environmentId box");
    assert.deepEqual(message.notification?.source, {
      kind: "system",
      forkWorkReport: { environmentId: box, threadId: workId },
    });
    yield* orchestrator.dispatch({
      type: "thread.project.track",
      commandId: CommandId.make("other-child"),
      threadId: sprintId,
      source: { environmentId: box, threadId: sprintId },
      attached: true,
    });
    for (const threadId of [workId, sprintId]) {
      yield* orchestrator.dispatch({
        type: "thread.project.track",
        commandId: CommandId.make(`drop:${threadId}`),
        threadId: sprintId,
        source: { environmentId: box, threadId },
        attached: false,
      });
      const lead = yield* orchestrator.getThreadShell(sprintId);
      assert.deepEqual(
        lead?.forkReportSources,
        threadId === workId ? [{ environmentId: box, threadId: sprintId }] : undefined,
      );
    }
  }).pipe(Effect.provide(ForkBotWorkReports.layer.pipe(Layer.provideMerge(layerTest)))),
);
