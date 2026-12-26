import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { deriveMessagesTimelineRows } from "~/components/chat/MessagesTimeline.logic";
import type { TimelineEntry } from "~/session-logic";

import { finishNoticesOnLines, subagentsAfterSteps } from "./forkSubagentsAfterSteps";

const createdAt = "2026-01-01T00:00:00Z";
const step = (id: string, entry: object = {}) => ({
  id,
  kind: "work",
  createdAt,
  entry: {
    id,
    createdAt,
    runId: "run-1",
    label: id,
    tone: "tool",
    itemType: "command_execution",
    toolLifecycleStatus: "completed",
    ...entry,
  },
});
const agent = (id: string, runId = "run-1", status = "running", startedAt: unknown = null) => ({
  id,
  kind: "event",
  createdAt,
  projectedItem: {
    item: {
      id,
      type: "subagent",
      runId,
      subagentId: id,
      childThreadId: `${id}-thread`,
      status,
      startedAt,
    },
  },
});
const reply = (id: string) => ({
  id,
  kind: "message",
  createdAt,
  message: { id, role: "assistant", text: id, runId: "run-1", createdAt, updatedAt: createdAt },
});
const notice = (id: string, taskIds: ReadonlyArray<string>, outcome = "completed") =>
  step(id, {
    itemType: "notification",
    projectedItem: {
      item: {
        type: "notification",
        runId: "run-1",
        outcome,
        source: { kind: "delegated_task", taskIds },
      },
    },
  });
const order = (entries: ReadonlyArray<object>, working: boolean, ...unshown: string[]) =>
  subagentsAfterSteps(entries as ReadonlyArray<TimelineEntry>, {
    working,
    unshownIds: new Set(unshown),
  })
    .map((entry) => entry.id)
    .join(" ");

const settledRows = (timelineEntries: ReadonlyArray<object>, options: object = {}) =>
  deriveMessagesTimelineRows({
    timelineEntries: timelineEntries as never,
    latestRun: null,
    isWorking: false,
    activeTurnStartedAt: null,
    turnDiffSummaries: [],
    supportsConversationRollback: false,
    ...options,
  });

describe("subagentsAfterSteps", () => {
  it("draws one summary row, one batch, then the running step", () => {
    const rows = deriveMessagesTimelineRows({
      timelineEntries: [
        step("s1"),
        agent("a1"),
        step("s2"),
        agent("a2"),
        step("s3", { toolLifecycleStatus: "inProgress" }),
      ] as never,
      latestRun: {
        runId: "run-1" as never,
        status: "running",
        startedAt: createdAt,
        completedAt: null,
      },
      isWorking: true,
      activeTurnStartedAt: createdAt,
      turnDiffSummaries: [],
      supportsConversationRollback: false,
    });
    const batch = rows.findIndex((row) => row.kind === "event");
    expect(rows.filter((row) => row.kind === "event")).toHaveLength(1);
    expect(rows[batch]).toMatchObject({
      subagents: [{ item: { id: "a1" } }, { item: { id: "a2" } }],
    });
    expect(rows[batch - 1]).toMatchObject({ kind: "work-toggle", hiddenCount: 2 });
    expect(rows[batch + 1]).toMatchObject({ kind: "work-live", entry: { id: "s3" } });
  });

  it("keeps the newest steps last while the turn works, and joins them once it stops", () => {
    const entries = [step("s1"), agent("a1"), step("s2")];
    expect(order(entries, true)).toBe("s1 a1 s2");
    expect(order(entries, false)).toBe("s1 s2 a1");
  });

  it("joins the steps on both sides of a held reply, which draws no row", () => {
    const entries = [step("s1"), agent("a1"), step("s2"), reply("r1"), agent("a2"), step("s3")];
    expect(order(entries, true, "r1")).toBe("s1 s2 a1 a2 r1 s3");
    expect(order([step("s1"), agent("a1"), step("s2"), reply("r1"), step("s3")], true, "r1")).toBe(
      "s1 s2 a1 r1 s3",
    );
  });

  it("draws a settled turn's subagents as one batch, without their finish notices", () => {
    const rows = settledRows([
      step("s1"),
      agent("a1", "run-1", "completed"),
      agent("a2", "run-1", "completed"),
      reply("between"),
      notice("n2", ["a2"]),
      step("s2"),
      notice("n1", ["a1"]),
      agent("a3", "run-1", "failed"),
      notice("n3", ["a3"], "failed"),
      reply("final"),
    ]);
    expect(rows.map((row) => row.kind)).toEqual(["turn-fold", "event", "message"]);
    expect(rows[1]).toMatchObject({
      subagents: [{ item: { id: "a1" } }, { item: { id: "a2" } }, { item: { id: "a3" } }],
    });
  });

  it("times a turn in launch order, not in the order it draws", () => {
    const at = (entry: object, second: number) => ({
      ...entry,
      createdAt: `2026-01-01T00:00:0${second}Z`,
    });
    // Interrupted hours later: only the turn's last entry may end it.
    const stoppedLater = step("s1", {
      projectedItem: {
        item: {
          type: "command_execution",
          status: "interrupted",
          completedAt: DateTime.makeUnsafe("2026-01-01T03:00:00Z"),
        },
      },
    });
    const rows = settledRows([
      at(agent("a1", "run-1", "completed"), 1),
      at(stoppedLater, 2),
      at(step("s2"), 6),
    ]);
    expect(rows.find((row) => row.kind === "turn-fold")).toMatchObject({ label: "Worked for 5s" });
  });

  it("keeps one batch around a compaction a host does not show", () => {
    const compaction = step("c1", {
      itemType: undefined,
      sourceActivityKind: "context-compaction",
      structuredPayload: { type: "compaction", status: "completed", runId: "run-1" },
    });
    const entries = [
      agent("a1", "run-1", "completed"),
      compaction,
      step("s1"),
      agent("a2", "run-1", "completed"),
      reply("final"),
    ];
    const batches = (forkHosted: boolean) =>
      settledRows(entries, { forkHosted, expandedRunIds: new Set(["run-1"]) }).filter(
        (row) => row.kind === "event",
      ).length;
    expect(batches(true)).toBe(1);
    expect(batches(false)).toBe(2);
  });

  it("keeps a stopped subagent out of Show more", () => {
    const rows = settledRows([
      step("s1"),
      ...["a1", "a2", "a3", "a4"].map((id) => agent(id, "run-1", "completed")),
      agent("a5", "run-1", "cancelled"),
      reply("final"),
    ]);
    expect(rows.find((row) => row.kind === "event")).toMatchObject({
      subagents: ["a1", "a2", "a3", "a5"].map((id) => ({ item: { id } })),
    });
  });

  it("keeps a notice no line in its turn answers for", () => {
    const hidden = (...entries: ReadonlyArray<object>) => [
      ...finishNoticesOnLines(entries as ReadonlyArray<TimelineEntry>),
    ];
    const ended = agent("a1", "run-1", "completed");
    expect(hidden(ended, notice("n", ["a1"]))).toEqual(["n"]);
    expect(hidden(ended, notice("n", ["a1", "a2"]))).toEqual([]);
    expect(hidden(ended, notice("n", ["a1"], "updated"))).toEqual([]);
    expect(hidden(agent("a1"), notice("n", ["a1"]))).toEqual([]);
    const resumed = DateTime.makeUnsafe("2026-01-01T00:00:09Z");
    expect(hidden(agent("a1", "run-1", "failed", resumed), notice("n", ["a1"]))).toEqual([]);
    expect(hidden({ ...ended, attempt: { id: "superseded" } }, notice("n", ["a1"]))).toEqual([]);
    expect(hidden(agent("a1", "run-0", "completed"), notice("n", ["a1"]))).toEqual([]);
  });

  it("never moves work across a shown reply, a question, an error, or another run", () => {
    for (const edge of [
      reply("edge"),
      step("edge", { questionAnswer: {} }),
      step("edge", { itemType: "approval_request" }),
      step("edge", { itemType: "user_input_request" }),
      step("edge", { itemType: "error", tone: "error" }),
    ]) {
      expect(order([agent("a1"), edge, step("s1")], false)).toBe("a1 edge s1");
    }
    expect(order([agent("a1", "run-0"), step("s1")], false)).toBe("a1 s1");
  });
});
