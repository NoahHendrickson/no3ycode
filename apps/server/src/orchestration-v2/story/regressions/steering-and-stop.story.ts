/* fork:begin fork-lead-notes — see .fork/customizations.yaml#fork-lead-notes */
import { assert } from "@effect/vitest";
import { RuntimeRequestId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
/* fork:end fork-lead-notes */
import { describe, it } from "@effect/vitest";
import { EnvironmentId } from "@t3tools/contracts";

import { Provider, Story, Thread } from "../Story.ts";

/**
 * High-consequence regression guards migrated from legacy SteeringCompletion / ThreadStop suites.
 * Each test names the exact user-visible symptom it guards against.
 */
describe("Regressions: Steering & Stop Safety", () => {
  const story = Story.make({ name: "steering-stop-regressions" });

  it.effect(
    "a restart delivers pending agent steers once and leaves the sender free to continue",
    () => {
      const t = Thread.ref("restart-steers");
      const sender = {
        createdBy: "agent",
        creationSource: "mcp",
        senderThreadId: Thread.ref("worker"),
        deliveryIntent: "auto",
      } as const;
      const steer = (text: string) => [
        Story.when(Thread.send(t, text, sender)),
        Story.call(Provider.steerTurn, { threadId: t }),
        Story.succeed(Provider.steerTurn),
        Story.emit(Provider.steerUpdated(t, { status: "pending" })),
      ];
      return story(
        Story.runningTurn(t, "first"),
        ...steer("update one"),
        ...steer("update two"),
        Story.when(Thread.restart(t, "replacement")),
        Story.turnInterrupts(t),
        Story.turnStarts(
          t,
          /worker[^\n]*\n\nupdate one\n\n[^\n]*worker[^\n]*\n\nupdate two\n\nUser message:\nreplacement$/,
        ),
        Story.emit(Provider.restartPromptRecorded(t)),
        Story.emit(Provider.turnCompleted(t)),
        Story.runs(t, ["completed"]),
        Story.when(Thread.send(t, "next", sender)),
        Story.turnStarts(t, /next$/),
        Story.runs(t, ["completed", "running"]),
      );
    },
  );

  it.effect("requeues an unread steer when the replacement drops its prompt", () => {
    const t = Thread.ref("dropped-restart");
    return story(
      Story.runningTurn(t, "first"),
      Story.when(Thread.steer(t, "update")),
      Story.call(Provider.steerTurn, { threadId: t }),
      Story.succeed(Provider.steerTurn),
      Story.emit(Provider.steerUpdated(t, { status: "pending" })),
      Story.when(Thread.restart(t, "replacement")),
      Story.turnInterrupts(t),
      Story.turnStarts(t, "update\n\nreplacement"),
      Story.emit(Provider.turnInterrupted(t, { promptDropped: true })),
      Story.turnStarts(t, /update$/),
      Story.runs(t, ["interrupted", "running"]),
    );
  });

  it.effect("a linked agent's queued command only holds back its own auto sends", () => {
    const target = Thread.ref("target");
    const agent = { createdBy: "agent", creationSource: "mcp", deliveryIntent: "auto" } as const;
    const sender = {
      environmentId: EnvironmentId.make("one"),
      threadId: Thread.ref("sender"),
      title: "Sender",
    };
    const send = (text: string, linkedSender = sender) =>
      Story.when(Thread.send(target, text, { ...agent, linkedSender }));
    return story(
      Story.runningTurn(target, "first"),
      send("/context"),
      send("same sender", { ...sender, title: "Renamed" }),
      Story.runs(target, ["running", "queued", "queued"]),

      send("other thread", { ...sender, threadId: Thread.ref("other") }),
      Story.call(Provider.steerTurn, { threadId: target, text: /other thread$/ }),
      Story.succeed(Provider.steerTurn),
      send("other environment", { ...sender, environmentId: EnvironmentId.make("two") }),
      Story.call(Provider.steerTurn, { threadId: target, text: /other environment$/ }),
      Story.succeed(Provider.steerTurn),

      Story.when(Thread.send(target, "/help", agent)),
      Story.when(Thread.send(target, "unknown sender", agent)),
      Story.runs(target, ["running", "queued", "queued", "queued", "queued"]),
    );
  });

  /* fork:begin fork-lead-notes — see .fork/customizations.yaml#fork-lead-notes */
  describe("project lead notes", () => {
    const threadId = Thread.ref("lead-note");
    const lead = Thread.ref("lead");
    const requestId = RuntimeRequestId.make("owner");
    const environmentId = EnvironmentId.make("workstation");
    const note = (text: string, timing: "now" | "afterAnswer", linked = false) =>
      Story.when({
        _tag: "CommandBuilder",
        label: text,
        threadId,
        build: (ctx, tid) =>
          Effect.succeed({
            type: "message.dispatch",
            commandId: ctx.nextCommandId("note"),
            threadId: tid,
            messageId: ctx.nextMessageId("note"),
            text,
            attachments: [],
            createdBy: "agent",
            creationSource: "mcp",
            ...(linked
              ? { linkedSender: { environmentId, threadId: lead, title: "Lead" } }
              : { senderThreadId: lead }),
            forkQuestionTiming: timing,
            deliveryIntent: "auto",
            dispatchMode: { type: "start_immediately" },
          }),
      });
    const assigned = (linked = false) => [
      Story.runningTurn(threadId, "plan"),
      Story.when({
        _tag: "CommandBuilder",
        label: "work for lead",
        threadId,
        build: (ctx, tid) =>
          linked
            ? Effect.succeed({
                type: "thread.project.set",
                commandId: ctx.nextCommandId("attach"),
                threadId: tid,
                owner: { threadId: lead, environmentId },
                attached: true,
              } as const)
            : Effect.succeed({
                type: "thread.tag.set",
                commandId: ctx.nextCommandId("tag"),
                threadId: tid,
                tag: `bot-work:${lead}`,
                tagged: true,
              }),
      }),
    ];
    const waiting = (linked = false) => [
      ...assigned(linked),
      Story.emit(
        Provider.turnItem(threadId, {
          id: "card",
          type: "user_input_request",
          status: "waiting",
          requestId,
          questions: [{ id: "time", header: "When", question: "When can we start?", options: [] }],
        }),
      ),
      Story.emit(Provider.userInputRequest(threadId, { id: requestId })),
    ];
    const answer = Story.when(
      Thread.respond(threadId, requestId, { answers: { time: "tomorrow" } }),
    );
    it.effect(
      "keeps the card open after a revision and delivers earlier notes after the answer",
      () =>
        story(
          ...waiting(),
          note("background", "afterAnswer"),
          Story.runs(threadId, ["running", "queued"]),
          Story.when(Thread.promoteQueued(threadId)),
          Story.rejected("OrchestratorDispatchError", /waiting for an owner response/),
          note("shorter test", "now"),
          Story.turnInterrupts(threadId),
          Story.turnStarts(threadId, /shorter test[\s\S]*wait for the owner's decision/),
          Story.emit(Provider.turnCompleted(threadId)),
          Story.projection(threadId, (p) => {
            assert.equal(p.runtimeRequests[0]?.status, "pending");
            assert.isUndefined(p.runtimeRequests[0]?.answers);
            assert.equal(p.runtimeRequests[0]?.responseCapability.type, "message");
            assert.equal(p.turnItems.find((item) => item.id === "card")?.status, "waiting");
            assert.equal(p.runs[1]?.status, "queued");
          }),
          Story.reconcile("startup"),
          Story.when(Thread.startQueued(threadId)),
          Story.rejected("OrchestratorDispatchError", /waiting for an owner response/),
          answer,
          Story.turnStarts(threadId, /tomorrow$/),
          Story.emit(Provider.turnCompleted(threadId)),
          Story.turnStarts(threadId, /background$/),
          Story.projection(threadId, (p) => {
            assert.deepEqual(p.runtimeRequests[0]?.answers, { time: "tomorrow" });
          }),
        ),
    );
    it.effect("keeps an answer that arrives before Claude confirms the interruption", () =>
      Story.make({
        providers: {
          claude: {
            driver: "claudeAgent",
            capabilities: { turns: { supportsSteeringByInterruptRestart: false } },
          },
        },
      })(
        ...waiting(true),
        note("background", "afterAnswer", true),
        note("new premise", "now", true),
        Story.call(Provider.interruptTurn, { threadId }),
        answer,
        Story.succeed(Provider.interruptTurn),
        Story.emit(Provider.turnInterrupted(threadId)),
        Story.turnStarts(threadId, /new premise/),
        Story.emit(Provider.turnCompleted(threadId)),
        Story.turnStarts(threadId, /tomorrow$/),
        Story.emit(Provider.turnCompleted(threadId)),
        Story.turnStarts(threadId, /background$/),
      ),
    );
    it.effect("keeps the question answerable when the provider never confirms the stop", () =>
      story(
        ...waiting(),
        note("revision", "now"),
        Story.call(Provider.interruptTurn, { threadId }),
        Story.succeed(Provider.interruptTurn),
        Story.advance("2 seconds"),
        Story.turnStarts(threadId, /revision/),
        Story.projection(threadId, (p) => {
          assert.equal(p.runtimeRequests[0]?.status, "pending");
          assert.equal(p.turnItems.find((item) => item.id === "card")?.status, "waiting");
        }),
        Story.emit(Provider.turnCompleted(threadId)),
        answer,
        Story.turnStarts(threadId, /tomorrow$/),
      ),
    );
    it.effect("releases a held note when the owner dismisses an idle question", () =>
      story(
        ...waiting(),
        note("revision", "now"),
        Story.turnInterrupts(threadId),
        Story.turnStarts(threadId, /revision/),
        Story.emit(Provider.turnCompleted(threadId)),
        note("background", "afterAnswer"),
        Story.when(Thread.respond(threadId, requestId, { decision: "cancel" })),
        Story.turnStarts(threadId, /background$/),
      ),
    );
    it.effect("reports immediate delivery on the message and preserves queued commands", () =>
      story(
        ...assigned(),
        Story.emit(Provider.userInputRequest(threadId, { id: requestId, responseMode: "message" })),
        note("revision", "now"),
        Story.call(Provider.steerTurn, { threadId, text: /revision/ }),
        Story.succeed(Provider.steerTurn),
        Story.projection(threadId, (p) => {
          assert.equal(p.messages.at(-1)?.forkQuestionDelivery?.timing, "now");
        }),
        Story.emit(Provider.turnCompleted(threadId)),
        note("second", "now"),
        Story.turnStarts(threadId, /second/),
        Story.projection(threadId, (p) => {
          assert.equal(p.messages.at(-1)?.forkQuestionDelivery?.timing, "now");
        }),
        note("/compact", "now"),
        Story.projection(threadId, (p) => {
          assert.equal(p.messages.at(-1)?.text, "/compact");
          assert.equal(p.runs.at(-1)?.forkQuestionDelivery?.timing, "afterAnswer");
        }),
      ),
    );
    it.effect("omits the revision reminder when a live request lacks a resumable card", () =>
      story(
        ...assigned(),
        Story.emit(Provider.userInputRequest(threadId, { id: requestId })),
        note("revision", "now"),
        Story.projection(threadId, (p) => {
          assert.equal(p.messages.at(-1)?.text, "[Lead note] revision");
          assert.equal(p.runs.at(-1)?.forkQuestionDelivery?.reason, "notResumable");
        }),
      ),
    );
    it.effect("defers a revision without detaching the card if interrupt planning fails", () =>
      Story.make({
        providers: {
          codex: { driver: "codex", capabilities: { turns: { supportsInterrupt: false } } },
        },
      })(
        ...waiting(),
        note("revision", "now"),
        Story.runs(threadId, ["running", "queued"]),
        Story.projection(threadId, (p) => {
          assert.equal(p.runtimeRequests[0]?.responseCapability.type, "live");
          assert.equal(p.messages.at(-1)?.text, "[Lead note] revision");
          assert.equal(p.runs.at(-1)?.forkQuestionDelivery?.reason, "interruptFailed");
        }),
      ),
    );
    it.effect("keeps ordinary Stop settlement for unrelated message questions", () =>
      story(
        ...assigned(),
        Story.emit(Provider.userInputRequest(threadId, { id: requestId, responseMode: "message" })),
        Story.when(Thread.stop(threadId)),
        Story.call(Provider.interruptTurn, { threadId }),
        Story.succeed(Provider.interruptTurn),
        Story.advance("2 seconds"),
        Story.projection(threadId, (p) => {
          assert.equal(p.runtimeRequests[0]?.status, "cancelled");
        }),
      ),
    );
    it.effect("never interrupts an approval to pass a note", () =>
      story(
        ...waiting(),
        Story.emit(Provider.approvalRequest(threadId, { id: "permission" })),
        note("revision", "now"),
        Story.runs(threadId, ["running", "queued"]),
        Story.projection(threadId, (p) => {
          assert.equal(p.runs[1]?.forkQuestionDelivery?.timing, "afterAnswer");
          assert.deepEqual(
            p.runtimeRequests.map((r) => [r.status, r.responseCapability.type]),
            [
              ["pending", "live"],
              ["pending", "live"],
            ],
          );
        }),
      ),
    );
  });
  /* fork:end fork-lead-notes */
  it.effect("[PR #16926] refuses a steer after Stop so a stopped run is never resurrected", () => {
    const t1 = Thread.ref("no-steer-after-stop");
    return story(
      Story.runningTurn(t1, "first"),
      Story.when(Thread.stop(t1)),
      Story.call(Provider.interruptTurn, { threadId: t1 }),

      // Stop is already committed (interrupt in flight); steering the stopped run must be refused.
      Story.when(Thread.steer(t1, "too late")),
      Story.rejected("OrchestratorDispatchError", /is stopping and cannot be steered/),

      Story.succeed(Provider.interruptTurn),
      Story.emit(Provider.turnInterrupted(t1)),
      Story.runs(t1, ["interrupted"]),
    );
  });

  it.effect(
    "[PR #52085] refuses an agent steer into a turn waiting on a live user question",
    () => {
      const t1 = Thread.ref("no-agent-steer-on-question");
      return story(
        Story.runningTurn(t1, "ask user"),
        Story.emit(Provider.userInputRequest(t1, { id: "q-live" })),

        Story.when(
          Thread.steer(t1, "agent nudge", {
            createdBy: "agent",
            creationSource: "mcp",
          }),
        ),
        Story.rejected("OrchestratorSteerBlockedByQuestionError"),

        Story.emit(Provider.turnCompleted(t1)),
        Story.runs(t1, ["completed"]),
      );
    },
  );

  it.effect(
    "[#32891] starts a restart_active as a fresh run when the target turn finishes before interrupt",
    () => {
      const t1 = Thread.ref("restart-missed-turn");
      return story(
        Story.runningTurn(t1, "first"),

        // Turn 1 finishes right as restart_active is dispatched targeting run 1.
        Story.emit(Provider.turnCompleted(t1)),
        Story.when(Thread.restart(t1, "fresh replacement")),

        Story.turnStarts(t1, "fresh replacement"),
        Story.runs(t1, ["completed", "running"]),
      );
    },
  );

  it.effect(
    "[PR #16926] queues a plain send behind a stopped queue and releases the hold without dropping items",
    () => {
      const t1 = Thread.ref("plain-send-releases-stopped-queue");
      return story(
        Story.runningTurn(t1, "first"),
        Story.when(Thread.queue(t1, "held-first")),
        Story.when(Thread.stop(t1)),
        Story.turnInterrupts(t1),
        Story.runs(t1, ["interrupted", "queued:held"]),

        // Plain user send runs immediately, releases the hold, and held-first runs right after.
        Story.when(Thread.send(t1, "second-after-stop")),
        Story.turnStarts(t1, "second-after-stop"),
        Story.runs(t1, ["interrupted", "queued", "running"]),

        Story.emit(Provider.turnCompleted(t1)),
        Story.turnStarts(t1, "held-first"),
        Story.runs(t1, ["interrupted", "completed", "running"]),
      );
    },
  );
});
