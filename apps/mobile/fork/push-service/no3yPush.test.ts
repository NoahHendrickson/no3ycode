import type { EnvironmentId, ProjectId, RunId, ThreadId } from "@t3tools/contracts";
import {
  MessageId,
  ProviderInstanceId,
  RuntimeRequestId,
  ScheduledTaskId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it, vi } from "vite-plus/test";

import { extractAgentNotificationDeepLink } from "../../src/features/agent-awareness/notificationPayload";
import {
  apnsPayload,
  applyShellItem,
  AT_MAC_IDLE_MS,
  isAutomationRunWithoutThread,
  transcriptSilentReason,
  makeBurstGate,
  makeTracker,
  no3yLiveActivityCard,
  observeThread,
  pairingTokenFromUrl,
  parseRegistration,
  QUIET_FOLLOW_UP_MS,
  type AlertRun,
  type ApnsNotification,
} from "./no3yPush.mts";

function tracker(macIdleMs: () => number | null = () => null) {
  const sent: ApnsNotification[] = [];
  const silenced: string[] = [];
  const changes = { count: 0 };
  const t = makeTracker(
    "env-1" as EnvironmentId,
    // alertUnlessSilent drops a run the tracker gave a silent reason.
    (notification, run) =>
      run.silentReason === null
        ? sent.push(notification)
        : silenced.push(`${run.threadId}: ${run.silentReason}`),
    () => changes.count++,
    macIdleMs,
  );
  t.projectTitles.set("project-1", "no3ycode");
  return Object.assign(t, { sent, silenced, changes });
}

type ObservedThread = Parameters<typeof observeThread>[1];

const thread = (overrides: Partial<ObservedThread>): ObservedThread => ({
  id: "thread-1" as ThreadId,
  projectId: "project-1" as ProjectId,
  lineage: {
    rootThreadId: "thread-1" as ThreadId,
    parentThreadId: null,
    relationshipToParent: null,
  },
  title: "Fix the composer",
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
  status: "running" as const,
  pendingRuntimeRequest: null,
  settledOverride: null,
  updatedAt: DateTime.makeUnsafe("2026-11-22T12:00:00.000Z"),
  latestRunId: null,
  archivedAt: null,
  creationSource: "web",
  latestVisibleMessage: null,
  ...overrides,
});

const at = (iso: string) => DateTime.makeUnsafe(`2026-11-28T12:${iso}.000Z`);

const subagent = (pendingRuntimeRequest: ObservedThread["pendingRuntimeRequest"]) => ({
  ...thread({ pendingRuntimeRequest }),
  id: "child-1" as ThreadId,
  lineage: {
    rootThreadId: "thread-1" as ThreadId,
    parentThreadId: "thread-1" as ThreadId,
    relationshipToParent: "subagent" as const,
  },
  title: "Delegated task",
  activityRunStatus: "waiting" as const,
});

const approval = (id: string) => ({
  id: RuntimeRequestId.make(id),
  kind: "command" as const,
  createdAt: DateTime.makeUnsafe("2026-11-22T12:00:00.000Z"),
});

describe("no3y push transitions", () => {
  it("alerts once per approval wait, never for the startup snapshot", () => {
    const t = tracker();
    observeThread(t, thread({ pendingRuntimeRequest: approval("a") }), true);
    expect(t.sent).toEqual([]);

    observeThread(t, thread({}), false);
    observeThread(t, thread({ pendingRuntimeRequest: approval("b") }), false);
    observeThread(t, thread({ pendingRuntimeRequest: approval("b") }), false);
    observeThread(t, thread({ pendingRuntimeRequest: approval("c") }), false);
    expect(t.sent.map((n) => n.body)).toEqual([
      "Approval needed: no3ycode",
      "Approval needed: no3ycode",
    ]);
  });

  it("alerts on the top-level thread when its subagent waits on an approval", () => {
    const t = tracker();
    observeThread(t, thread({}), true);
    observeThread(t, subagent(approval("child-a")), false);
    observeThread(t, subagent(approval("child-a")), false);
    observeThread(t, subagent(null), false);
    observeThread(t, subagent(approval("child-b")), false);
    expect(t.sent.map((n) => [n.title, n.body])).toEqual([
      ["Fix the composer", "Approval needed: no3ycode"],
      ["Fix the composer", "Approval needed: no3ycode"],
    ]);
  });

  it("only alerts a thread first seen already finished when it finished while watching", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const t = tracker();
    const before = DateTime.makeUnsafe(t.startedAt - 1_000);
    observeThread(t, thread({ status: "completed", latestRunCompletedAt: before }), false);
    vi.advanceTimersByTime(5_000);
    expect(t.sent).toEqual([]);

    const later = DateTime.makeUnsafe(t.startedAt + 1_000);
    const unseen = { ...thread({ status: "completed", latestRunCompletedAt: later }) };
    observeThread(t, { ...unseen, id: "thread-2" as ThreadId }, false);
    vi.advanceTimersByTime(5_000);
    expect(t.sent.map((n) => n.body)).toEqual(["Agent finished: no3ycode"]);
  });

  it("stays silent for an automation run hidden from the thread list until it is pinned", () => {
    const t = tracker();
    const run = { scheduledTaskId: ScheduledTaskId.make("scheduled-task:review") };
    observeThread(t, { ...thread({}), ...run }, false);
    observeThread(t, { ...thread({ pendingRuntimeRequest: approval("a") }), ...run }, false);
    expect(t.sent).toEqual([]);

    const pinned = { ...run, pinnedAt: DateTime.makeUnsafe("2026-11-22T12:00:00.000Z") };
    observeThread(t, { ...thread({ pendingRuntimeRequest: approval("b") }), ...pinned }, false);
    expect(t.sent.map((n) => n.body)).toEqual(["Approval needed: no3ycode"]);
  });

  it("holds a completion and drops it when the thread resumes", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const t = tracker();
    observeThread(t, thread({}), false);
    observeThread(t, thread({ status: "completed" }), false);
    observeThread(t, thread({}), false);
    vi.advanceTimersByTime(5_000);
    expect(t.sent).toEqual([]);

    observeThread(t, thread({ status: "completed" }), false);
    vi.advanceTimersByTime(5_000);
    expect(t.sent.map((n) => [n.title, n.body])).toEqual([
      ["Fix the composer", "Agent finished: no3ycode"],
    ]);
  });

  it("still alerts a completion that is settled during the hold", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const t = tracker();
    observeThread(t, thread({}), false);
    observeThread(t, thread({ status: "completed" }), false);
    observeThread(t, thread({ status: "completed", settledOverride: "settled" }), false);
    vi.advanceTimersByTime(5_000);
    expect(t.sent.map((n) => n.body)).toEqual(["Agent finished: no3ycode"]);
  });
});

describe("completions that don't need the owner", () => {
  const finish = (t: ReturnType<typeof tracker>, shell: ObservedThread) => {
    observeThread(t, { ...shell, status: "running" }, false);
    observeThread(t, { ...shell, status: "completed" }, false);
    vi.advanceTimersByTime(5_000);
  };
  const sprint = (overrides: Partial<ObservedThread>) =>
    thread({ id: "sprint-1" as ThreadId, title: "Sprint", tags: ["sprint", "bot"], ...overrides });
  const report = (updatedAt: DateTime.Utc) => ({
    id: MessageId.make("report"),
    role: "assistant" as const,
    text: "PR #580 is ready for your merge OK.",
    updatedAt,
  });

  it("pushes a bot's wake only when it made a report", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const t = tracker();
    // The report on the shell predates this wake, so the wake replied "Nothing to report."
    finish(
      t,
      sprint({ latestRunRequestedAt: at("05:00"), latestVisibleMessage: report(at("01:00")) }),
    );
    finish(t, sprint({ latestRunRequestedAt: at("06:00"), latestVisibleMessage: null }));
    expect(t.sent).toEqual([]);
    finish(
      t,
      sprint({ latestRunRequestedAt: at("07:00"), latestVisibleMessage: report(at("07:30")) }),
    );
    expect(t.sent.map((n) => n.title)).toEqual(["Sprint"]);
    expect(t.silenced).toEqual(["sprint-1: nothing to report", "sprint-1: nothing to report"]);
  });

  it("leaves a bot's work finishing to its bot, but still pushes the work's questions", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const t = tracker();
    const child = (overrides: Partial<ObservedThread>) =>
      thread({ id: "child-1" as ThreadId, tags: ["bot-work:sprint-1"], ...overrides });
    observeThread(t, sprint({ status: "idle" }), true);
    finish(t, child({}));
    observeThread(t, child({ pendingRuntimeRequest: approval("a") }), false);
    expect(t.sent.map((n) => n.body)).toEqual(["Approval needed: no3ycode"]);

    // An archived bot hears nothing (forkBotWorkReports), so its work pushes for itself.
    observeThread(t, sprint({ status: "idle", archivedAt: at("08:00") }), false);
    finish(t, child({}));
    expect(t.sent.map((n) => n.body)).toEqual([
      "Approval needed: no3ycode",
      "Agent finished: no3ycode",
    ]);
  });

  it("leaves a bot's work failing to its bot too, but not a thread of the owner's", () => {
    const t = tracker();
    const failed = { status: "failed" as const, latestRunCompletedAt: at("11:00") };
    observeThread(t, sprint({ status: "idle" }), true);
    observeThread(t, thread({ id: "child-1" as ThreadId, tags: ["bot-work:sprint-1"] }), false);
    observeThread(
      t,
      thread({ id: "child-1" as ThreadId, tags: ["bot-work:sprint-1"], ...failed }),
      false,
    );
    observeThread(t, thread({}), false);
    observeThread(t, thread(failed), false);
    expect(t.silenced).toEqual(["child-1: its bot reports it"]);
    expect(t.sent.map((n) => n.body)).toEqual(["Agent failed: no3ycode"]);
  });

  it("keeps a finish off the phone while the owner is at the Mac, never a wait or failure", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const idle = { ms: AT_MAC_IDLE_MS - 1 };
    const t = tracker(() => idle.ms);
    finish(t, thread({}));
    observeThread(t, thread({ pendingRuntimeRequest: approval("a") }), false);
    observeThread(t, thread({ status: "failed", latestRunCompletedAt: at("11:00") }), false);
    expect(t.silenced).toEqual(["thread-1: the owner is at the Mac"]);
    expect(t.sent.map((n) => n.body)).toEqual([
      "Approval needed: no3ycode",
      "Agent failed: no3ycode",
    ]);

    idle.ms = AT_MAC_IDLE_MS;
    finish(t, thread({}));
    expect(t.sent.map((n) => n.body).at(-1)).toBe("Agent finished: no3ycode");
  });

  it("skips a turn the owner started when a client had the thread open as it finished", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const t = tracker();
    const turn = {
      latestUserAuthoredMessageAt: at("10:00"),
      latestRunRequestedAt: at("10:00"),
      latestRunCompletedAt: at("11:00"),
    };
    observeThread(t, thread({ ...turn, status: "running" }), false);
    observeThread(t, thread({ ...turn, status: "completed" }), false);
    // The open thread records its visit during the hold.
    observeThread(t, thread({ ...turn, status: "completed", lastVisitedAt: at("11:01") }), false);
    vi.advanceTimersByTime(5_000);
    expect(t.silenced).toEqual(["thread-1: the owner watched it"]);

    // Nobody had it open, or a wake started the turn: it still pushes.
    finish(t, thread({ ...turn, lastVisitedAt: at("09:00") }));
    finish(t, thread({ ...turn, latestRunRequestedAt: at("10:30"), lastVisitedAt: at("11:01") }));
    expect(t.sent.map((n) => n.body)).toEqual([
      "Agent finished: no3ycode",
      "Agent finished: no3ycode",
    ]);
  });
});

it("lets a completion right after a sounding push arrive quietly, never a wait", () => {
  const quiet = makeBurstGate();
  const base = {
    title: "t",
    body: "b",
    environmentId: "env-1",
    threadId: "thread-1",
    deepLink: "/",
    completion: false,
  };
  const done = { ...base, completion: true };
  expect(quiet(done, 0)).toBe(false);
  expect(quiet(done, 60_000)).toBe(true);
  expect(quiet(base, 90_000)).toBe(false);
  // The window runs from the last push that sounded, not from the quiet one.
  expect(quiet(done, 90_000 + QUIET_FOLLOW_UP_MS - 1)).toBe(true);
  expect(quiet(done, 90_000 + QUIET_FOLLOW_UP_MS)).toBe(false);

  expect(apnsPayload(done, true).aps).toMatchObject({ "interruption-level": "passive" });
  expect(apnsPayload(done, true).aps).not.toHaveProperty("sound");
  expect(apnsPayload(base).aps).toMatchObject({ sound: "default" });
});

describe("live activity card", () => {
  const card = (t: ReturnType<typeof tracker>) =>
    no3yLiveActivityCard(t, Date.parse("2026-11-22T12:00:00.000Z"))?.rows.map((row) => [
      row.threadId,
      row.phase,
      row.provider,
    ]) ?? [];
  const item = (value: object) => value as unknown as Parameters<typeof applyShellItem>[1];
  const snapshot = (threads: ReadonlyArray<ObservedThread>) =>
    item({ kind: "snapshot", snapshot: { projects: [], threads } });

  it("follows a thread from running to finished to settled, even in the startup snapshot", () => {
    const t = tracker();
    observeThread(t, thread({}), true);
    expect(card(t)).toEqual([["thread-1", "running", "codex"]]);
    const finishedAt = DateTime.makeUnsafe(t.startedAt + 1_000);
    observeThread(t, thread({ status: "completed", latestRunCompletedAt: finishedAt }), false);
    expect(card(t)).toEqual([["thread-1", "completed", "codex"]]);
    observeThread(
      t,
      thread({ status: "completed", latestRunCompletedAt: finishedAt, settledOverride: "settled" }),
      false,
    );
    expect(card(t)).toEqual([]);
  });

  it("keeps showing a finish that predates the service once the card has shown the thread", () => {
    const t = tracker();
    observeThread(t, thread({}), true);
    expect(card(t)).toEqual([["thread-1", "running", "codex"]]);
    // Background work held the thread running; its run had finished before the service started.
    const before = DateTime.makeUnsafe(t.startedAt - 1_000);
    observeThread(t, thread({ status: "completed", latestRunCompletedAt: before }), false);
    expect(card(t)).toEqual([["thread-1", "completed", "codex"]]);
  });

  it("leaves off hidden automation runs and work that finished before the service started", () => {
    const t = tracker();
    const run = { scheduledTaskId: ScheduledTaskId.make("scheduled-task:review") };
    observeThread(t, { ...thread({}), ...run }, false);
    const before = DateTime.makeUnsafe(t.startedAt - 1_000);
    const done = thread({ status: "completed", latestRunCompletedAt: before });
    observeThread(t, { ...done, id: "thread-2" as ThreadId }, true);
    expect(card(t)).toEqual([]);
  });

  it("drops threads a reconnect snapshot no longer has, and wakes the publisher on every item", () => {
    const t = tracker();
    observeThread(t, thread({}), true);
    const other = { ...thread({ status: "completed" }), id: "thread-2" as ThreadId };
    applyShellItem(t, snapshot([other]));
    expect(card(t)).toEqual([]);
    expect(t.changes.count).toBe(1);

    // An empty full snapshot is authoritative too; a projects-only refresh is not.
    observeThread(t, thread({}), false);
    applyShellItem(
      t,
      item({
        kind: "snapshot",
        snapshot: { projects: [], threads: [] },
        resolvedRepositoryIdentityRoots: [],
      }),
    );
    expect(card(t)).toEqual([["thread-1", "running", "codex"]]);
    applyShellItem(t, snapshot([]));
    expect(card(t)).toEqual([]);
    expect(t.changes.count).toBe(3);
  });

  it("lets a parent stop waiting when its waiting subagent is gone", () => {
    const t = tracker();
    observeThread(t, thread({}), true);
    observeThread(t, subagent(approval("child-a")), true);
    expect(card(t)).toEqual([["thread-1", "waiting_for_approval", "codex"]]);
    applyShellItem(t, item({ kind: "thread.removed", threadId: "child-1" }));
    expect(card(t)).toEqual([["thread-1", "running", "codex"]]);

    observeThread(t, subagent(approval("child-b")), false);
    expect(card(t)).toEqual([["thread-1", "waiting_for_approval", "codex"]]);
    applyShellItem(t, snapshot([thread({})]));
    expect(card(t)).toEqual([["thread-1", "running", "codex"]]);
  });
});

describe("device registration", () => {
  const token = "a".repeat(64);
  it.each([
    ["a production build", "com.noahhendrickson.no3ycode", "com.noahhendrickson.no3ycode"],
    ["a dev build", "com.noahhendrickson.no3ycode.dev", "com.noahhendrickson.no3ycode.dev"],
    ["an app from before topics were sent", undefined, "com.noahhendrickson.no3ycode"],
    ["another app's bundle", "com.t3tools.t3code", null],
  ])("pushes %s on its own topic", (_name, topic, expected) => {
    const registration = parseRegistration(JSON.stringify({ token, topic }));
    expect(registration?.topic ?? null).toBe(expected);
  });
});

it("sends a payload the app's notification tap handler opens", () => {
  const payload = apnsPayload({
    title: "t",
    body: "b",
    environmentId: "env-1",
    threadId: "thread-1",
    deepLink: "/threads/env-1/thread-1",
    completion: false,
  });
  const response = { notification: { request: { content: { data: payload.body } } } };
  expect(extractAgentNotificationDeepLink(response)).toBe("/threads/env-1/thread-1");
});

describe("automation runs that make no thread stay silent", () => {
  const run = {
    threadId: "thread-1",
    latestRunId: "run-2",
    launchedByAutomation: false,
    coordinator: false,
    silentReason: null,
  };
  const user = (runId: string, scheduledTaskId?: string) => ({
    type: "user_message" as const,
    runId,
    createdBy: "user" as const,
    ...(scheduledTaskId ? { scheduledTaskId } : {}),
  });

  it.each([
    [
      "an automation posting into a thread with history",
      [user("run-1"), user("run-2", "task")],
      false,
      true,
    ],
    ["an automation run whose history is paged out", [user("run-2", "task")], true, true],
    ["an automation run that started the thread", [user("run-2", "task")], false, false],
    ["the owner's own message", [user("run-1"), user("run-2")], false, false],
  ])("%s", (_name, turnItems, hasMoreHistory, silent) => {
    expect(isAutomationRunWithoutThread(run, { turnItems, hasMoreHistory })).toBe(silent);
  });

  it("alerts for a run of a thread the automation launched", () => {
    expect(
      isAutomationRunWithoutThread(
        { ...run, launchedByAutomation: true },
        { turnItems: [user("run-1"), user("run-2", "task")], hasMoreHistory: false },
      ),
    ).toBe(false);
  });
});

describe("a coordinator's quiet wakes stay silent", () => {
  const coordinator = (overrides: Partial<ObservedThread>) =>
    thread({
      id: "coord-1" as ThreadId,
      title: "Coordinator",
      tags: ["coordinator"],
      ...overrides,
    });
  const notice = (outcome: "completed" | "updated" | "failed") => ({
    type: "notification" as const,
    runId: "run-2",
    source: { kind: "delegated_task" as const, taskIds: [] },
    outcome,
  });
  const reply = (text: string, runId = "run-2") => ({
    type: "assistant_message" as const,
    runId,
    text,
    streaming: false,
  });
  const owner = (runId: string) => ({
    type: "user_message" as const,
    runId,
    createdBy: "user" as const,
  });
  const launch = (status: "completed" | "running") => ({
    type: "dynamic_tool" as const,
    runId: "run-2",
    toolName: "mcp__t3-code__t3_thread_launch",
    status,
  });
  // The owner's earlier turn that started the child, then the wake's own items.
  const window = (...turnItems: Parameters<typeof transcriptSilentReason>[2]["turnItems"]) => ({
    hasMoreHistory: false,
    turnItems: [owner("run-1"), reply("Started the child.", "run-1"), ...turnItems],
  });
  const finished: ApnsNotification = {
    title: "Coordinator",
    body: "Agent finished: no3ycode",
    environmentId: "env-1",
    threadId: "coord-1",
    deepLink: "/threads/env-1/coord-1",
    completion: true,
  };
  const run = {
    threadId: "coord-1",
    latestRunId: "run-2",
    launchedByAutomation: false,
    coordinator: true,
    silentReason: null,
  };
  const quiet = window(notice("completed"), reply("Nothing to report."));

  it("hands the completion to the transcript check as a coordinator's", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const runs: AlertRun[] = [];
    const t = makeTracker(
      "env-1" as EnvironmentId,
      (_n, run) => runs.push(run),
      () => {},
    );
    for (const shell of [coordinator({}), thread({ id: "plain" as ThreadId })]) {
      observeThread(t, { ...shell, latestRunId: "run-2" as RunId }, false);
      observeThread(t, { ...shell, latestRunId: "run-2" as RunId, status: "completed" }, false);
    }
    vi.advanceTimersByTime(5_000);
    expect(runs.map((r) => [r.threadId, r.coordinator, r.silentReason])).toEqual([
      ["coord-1", true, null],
      ["plain", false, null],
    ]);
  });

  it.each([
    ["a finished child's wake that found nothing", quiet, "nothing to report"],
    [
      "a wake that reported the child's result",
      window(notice("completed"), reply("PR #600 is open.")),
      null,
    ],
    // The owner answers the question on its card; this push is how they hear of it.
    ["a child's question wake", window(notice("updated"), reply("Nothing to report.")), null],
    [
      "a wake that also carried a question",
      window(notice("completed"), notice("updated"), reply("Nothing to report.")),
      null,
    ],
    ["a failed child's wake", window(notice("failed"), reply("Nothing to report.")), null],
    [
      "a turn the owner started",
      window(owner("run-2"), notice("completed"), reply("Nothing to report.")),
      null,
    ],
    // A started thread is news, as on the desktop.
    [
      "a wake that launched a thread",
      window(notice("completed"), launch("completed"), reply("Nothing to report.")),
      null,
    ],
    [
      "a reply still streaming",
      window(notice("completed"), { ...reply("Nothing to report."), streaming: true }),
      null,
    ],
  ])("%s", (_name, snapshot, reason) => {
    expect(transcriptSilentReason(finished, run, snapshot)).toBe(reason);
  });

  it("still pushes a subagent's wait that alerts with the quiet wake as the latest run", () => {
    const approval = { ...finished, body: "Approval needed: no3ycode", completion: false };
    expect(transcriptSilentReason(approval, run, quiet)).toBeNull();
  });

  it("leaves other threads' quiet replies to their own rules", () => {
    expect(transcriptSilentReason(finished, { ...run, coordinator: false }, quiet)).toBeNull();
  });
});

it("reads the token from a pairing link", () => {
  expect(pairingTokenFromUrl("https://mac.tail.ts.net/#token=abc123")).toBe("abc123");
});
