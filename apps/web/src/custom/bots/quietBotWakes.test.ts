/** Fork-owned — see `.fork/customizations.yaml#fork-bots`. */
import type { ForkWorkRequestKind } from "@t3tools/contracts/orchestrationV2";
import type { MessageId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { FORK_BOT_QUIET_REPLY } from "@t3tools/shared/forkBotTags";
import { describe, expect, it } from "vite-plus/test";

import { deriveMessagesTimelineRows } from "~/components/chat/MessagesTimeline.logic";
import type { TimelineAttempt, TimelineEntry } from "~/session-logic";
import { quietWakesOf } from "./quietBotWakes";
import { workReportEntry } from "../forkWorkReportFixtures";
import type { ChatMessage, TurnDiffSummary } from "~/types";

const at = (minute: number) => `2026-11-16T14:${String(minute).padStart(2, "0")}:00.000Z`;

function message(
  runId: string,
  minute: number,
  fields: Pick<ChatMessage, "role" | "text"> & Partial<ChatMessage>,
  attempt?: TimelineAttempt["status"],
): TimelineEntry {
  const id = `${runId}:${fields.role}:${minute}`;
  return {
    id,
    kind: "message",
    createdAt: at(minute),
    message: {
      id: id as MessageId,
      runId: runId as RunId,
      createdAt: at(minute),
      updatedAt: at(minute),
      streaming: false,
      ...(fields.role === "user" ? { inputIntent: "turn_start" as const } : {}),
      ...fields,
    },
    ...(attempt === undefined
      ? {}
      : {
          attempt: {
            id: `${runId}:attempt` as TimelineAttempt["id"],
            runId: runId as RunId,
            attemptOrdinal: 1,
            rootNodeId: `${runId}:node` as TimelineAttempt["rootNodeId"],
            status: attempt,
            completedAt: null,
          },
        }),
  };
}

const owner = (runId: string, minute: number, text: string) =>
  message(runId, minute, { role: "user", text, createdBy: "user" });
const wake = (runId: string, minute: number) =>
  message(runId, minute, { role: "user", text: "Scheduled wake: check", createdBy: "agent" });
const reply = (
  runId: string,
  minute: number,
  text: string,
  attempt: TimelineAttempt["status"] = "completed",
) => message(runId, minute, { role: "assistant", text }, attempt);

const checkpoint = (runId: string, turnCount: number): TurnDiffSummary => ({
  runId: runId as RunId,
  completedAt: at(turnCount),
  assistantMessageId: null,
  checkpointTurnCount: turnCount,
  checkpointRef: `checkpoint-${turnCount}` as TurnDiffSummary["checkpointRef"],
  status: "missing",
  files: [],
});

function rowsFor(timelineEntries: ReadonlyArray<TimelineEntry>, extra = {}) {
  return deriveMessagesTimelineRows({
    timelineEntries,
    isWorking: false,
    activeTurnStartedAt: null,
    turnDiffSummaries: [checkpoint("a", 1), checkpoint("wake-1", 2), checkpoint("b", 3)],
    supportsConversationRollback: true,
    threadStartCheckpointAvailable: true,
    forkQuietWakes: "bot" as const,
    ...extra,
  });
}

const messageTexts = (rows: ReturnType<typeof rowsFor>) =>
  rows.flatMap((row) => (row.kind === "message" ? [row.message.text] : []));

describe("quiet bot wakes", () => {
  it("hides a wake that found nothing, and rewinding past it still lands right after it", () => {
    const entries = [
      owner("a", 1, "Watch the repo"),
      reply("a", 2, "On it."),
      wake("wake-1", 3),
      reply("wake-1", 4, "Nothing to report."),
      owner("b", 5, "Anything new?"),
      reply("b", 6, "No."),
    ];
    const rows = rowsFor(entries);
    expect(messageTexts(rows)).toEqual(["Watch the repo", "On it.", "Anything new?", "No."]);
    const rewindB = rows.find(
      (row) => row.kind === "message" && row.message.text === "Anything new?",
    );
    expect(rewindB?.kind === "message" ? rewindB.revertTurnCount : null).toBe(2);
    // Off (not a bot, or find open): every run shows.
    expect(messageTexts(rowsFor(entries, { forkQuietWakes: null }))).toHaveLength(6);
  });

  it("keeps a wake that is still running, failed, started a thread, or that the owner typed into", () => {
    const launch = (callStatus: "started" | "failed"): TimelineEntry => ({
      id: `wake-1:launch:${callStatus}`,
      kind: "fork-thread-launch",
      createdAt: at(4),
      runId: "wake-1" as RunId,
      launch: {
        // oxlint-disable-next-line t3code/no-untranslated-copy -- a fixture, not copy
        title: "Next step",
        threadId: callStatus === "started" ? ("thread-next" as ThreadId) : null,
        environmentId: null,
        callStatus,
      },
    });
    // The rules ask for a reply after starting a thread; the row shows even when it was quiet.
    const launched = [
      workReportEntry("thread-done", "wake-1"),
      launch("started"),
      reply("wake-1", 5, FORK_BOT_QUIET_REPLY),
    ];
    expect(quietRuns(launched, "bot").size).toBe(0);
    expect(rowsFor(launched).some((row) => row.kind === "message" && row.forkThreadRows)).toBe(
      true,
    );
    const notStarted = [
      wake("wake-1", 3),
      launch("failed"),
      reply("wake-1", 5, FORK_BOT_QUIET_REPLY),
    ];
    expect(quietRuns(notStarted, "bot")).toEqual(new Set(["wake-1"]));

    const running = [wake("wake-1", 3), reply("wake-1", 4, "Nothing to report.", "running")];
    expect(messageTexts(rowsFor(running, { runningRunId: "wake-1" }))).toHaveLength(2);
    // Paged-in history without attempts: only the live run counts as unfinished.
    const unpaged = [wake("wake-1", 3), { ...reply("wake-1", 4, "Nothing to report.") }];
    delete (unpaged[1] as { attempt?: unknown }).attempt;
    expect(messageTexts(rowsFor(unpaged, { runningRunId: "wake-1" }))).toHaveLength(2);
    expect(messageTexts(rowsFor(unpaged))).toHaveLength(0);

    const failed = [wake("wake-1", 3), reply("wake-1", 4, "Nothing to report.", "failed")];
    expect(messageTexts(rowsFor(failed))).toHaveLength(2);

    const steered = [
      wake("wake-1", 3),
      owner("wake-1", 4, "Also check the issues"),
      reply("wake-1", 5, "nothing to report"),
    ];
    expect(messageTexts(rowsFor(steered))).toHaveLength(3);

    const asked = [owner("b", 5, "Anything new?"), reply("b", 6, "Nothing to report.")];
    expect(messageTexts(rowsFor(asked))).toHaveLength(2);
  });

  const none = {
    unsettledRunId: null,
    failedRunIds: () => new Set<RunId>(),
    revealedMessageId: null,
  };
  const quietRuns = (entries: ReadonlyArray<TimelineEntry>, mode: "bot" | "coordinator") =>
    quietWakesOf(entries, mode, { ...none, keepRequestReports: false }).quietRunIds;
  /** The entries a quiet wake leaves, as the timeline shows them. */
  const hide = (
    entries: ReadonlyArray<TimelineEntry>,
    mode: "bot" | "coordinator",
    keepRequestReports = false,
  ) => {
    const { hidden } = quietWakesOf(entries, mode, { ...none, keepRequestReports });
    return entries.filter((entry) => !hidden.has(entry));
  };
  const item = (runId: string, minute: number, fields: Record<string, unknown>): TimelineEntry => ({
    id: `${runId}:item:${minute}`,
    kind: "event",
    createdAt: at(minute),
    projectedItem: { item: { runId, parentItemId: null, ...fields } } as never,
  });

  it("keeps a wake whose question or approval the owner answered, or that hit an error", () => {
    const quietWake = [wake("wake-1", 3), reply("wake-1", 6, "Nothing to report.")];
    for (const type of ["user_input_request", "approval_request"]) {
      const entries = [...quietWake, item("wake-1", 4, { type, status: "completed" })];
      expect(quietRuns(entries, "bot").size).toBe(0);
    }
    const errored = [
      ...quietWake,
      item("wake-1", 5, {
        type: "error",
        status: "failed",
        failure: { class: "provider", message: "Overloaded" },
      }),
    ];
    expect(messageTexts(rowsFor(errored))).toEqual(
      messageTexts(rowsFor(errored, { forkQuietWakes: null })),
    );
    expect(messageTexts(rowsFor(errored))).toContain("Nothing to report.");
  });

  it("drops a quiet wake a thread's question or approval started, all but its card where it is answered inline", () => {
    const kept = (request: ForkWorkRequestKind | undefined, inline = true) => {
      const entries = [
        wake("wake-1", 2),
        workReportEntry("work-1", "wake-1", request),
        reply("wake-1", 4, "Nothing to report."),
      ];
      return hide(entries, "bot", inline).map((entry) => entry.kind);
    };
    expect(kept("question")).toEqual(["work"]);
    expect(kept("approval")).toEqual(["work"]);
    // A finished report stays as its thread's one row.
    expect(kept(undefined)).toEqual(["work"]);
    // A host that does not answer inline loses its quiet wake whole.
    expect(kept("question", false)).toEqual([]);
  });

  it("drops a quiet wake a thread's report started from the report on, leaving one row per thread", () => {
    // As the server writes a report's wake: the notice (no message of its own), reads, the reply.
    const wakeOn = (
      threadId: string,
      runId: string,
      minute: number,
      text = FORK_BOT_QUIET_REPLY,
    ) => [
      workReportEntry(threadId, runId),
      item(runId, minute, { type: "dynamic_tool", status: "completed" }),
      reply(runId, minute + 1, text),
    ];
    const shown = (entries: ReadonlyArray<TimelineEntry>) =>
      hide(entries, "bot", true).map((entry) => entry.id);
    const first = wakeOn("thread-a", "wake-1", 2);
    const second = wakeOn("thread-a", "wake-2", 4);
    // Its reads ("Worked for") go, and only the thread's latest report stays, as its row.
    expect(shown([...first, ...second])).toEqual([second[0]!.id]);
    // A wake with news keeps its run; the quiet one before it goes whole.
    const news = wakeOn("thread-a", "wake-3", 6, "PR #558 is ready.");
    expect(shown([...first, ...news])).toEqual(news.map((entry) => entry.id));
    // Another thread keeps its own latest row.
    const other = wakeOn("thread-b", "wake-4", 8);
    expect(shown([...first, ...other, ...second])).toEqual([other[0]!.id, second[0]!.id]);
    // A thread launched here shows under its launch, so its quiet wakes go whole.
    const launch: TimelineEntry = {
      id: "launch",
      kind: "fork-thread-launch",
      createdAt: at(1),
      runId: "a" as RunId,
      launch: {
        title: "A",
        threadId: "thread-a" as ThreadId,
        environmentId: null,
        callStatus: "started",
      },
    };
    expect(shown([launch, ...first, ...second])).toEqual(["launch"]);
    // Two threads report into one quiet wake: each keeps its row, whichever starts the run.
    const both = [workReportEntry("thread-c", "wake-5"), ...wakeOn("thread-d", "wake-5", 10)];
    expect(shown(both)).toEqual([both[0]!.id, both[1]!.id]);
  });

  it("drops a coordinator's quiet reply to its child's question, keeping the question card", () => {
    // The server's notice of a delegated child's question, which renders the card inline.
    const parent = "coordinator-1";
    const notice: TimelineEntry = {
      id: `turn-item:message:${encodeURIComponent(`message:delegated-task-question:${parent}:request-1`)}`,
      kind: "work",
      createdAt: at(3),
      entry: {
        id: "notice",
        createdAt: at(3),
        runId: "wake-1" as RunId,
        label: "question",
        tone: "info",
        itemType: "notification",
        projectedItem: {
          item: {
            type: "notification",
            id: `turn-item:message:${encodeURIComponent(`message:delegated-task-question:${parent}:request-1`)}`,
            threadId: parent,
            source: { kind: "delegated_task", taskIds: ["task-1"], childThreadId: "child-1" },
          },
        } as never,
      },
    };
    // As the server writes it: the notice (no message entry of its own), the coordinator's read
    // of the question, then its reply.
    const { projectedItem: _notice, ...noticeEntry } = notice.entry;
    const read: TimelineEntry = {
      ...notice,
      id: "read",
      entry: { ...noticeEntry, id: "read", itemType: "dynamic_tool" },
    };
    const run = (text: string) => [notice, read, reply("wake-1", 4, text)];
    const quiet = run("Nothing to report.");
    expect(hide(quiet, "coordinator", true)).toEqual([notice]);
    // A sprint keeps only its own request reports: a delegated notice after its wake's prompt
    // goes with the quiet wake, as before.
    const sprintWake = [wake("wake-1", 1), notice, read, reply("wake-1", 4, "Nothing to report.")];
    expect(hide(sprintWake, "bot", true)).toEqual([]);
    // A reply that says something real stays, card and all.
    const answered = run("Red");
    expect(quietRuns(answered, "coordinator").size).toBe(0);
    // A coordinator's quiet run that no child's question started is not a wake to hide.
    const other = [wake("wake-2", 5), reply("wake-2", 6, "Nothing to report.")];
    expect(quietRuns(other, "coordinator").size).toBe(0);

    // The child's "finished" notice wakes it again; when that only repeats the card's answer the
    // whole run goes, notice included. A real reply keeps the run and its notice.
    const finished: TimelineEntry = {
      ...notice,
      id: "turn-item:message:finished",
      entry: {
        ...notice.entry,
        id: "finished",
        runId: "wake-3" as RunId,
        projectedItem: {
          item: {
            type: "notification",
            id: "turn-item:message:finished",
            threadId: parent,
            outcome: "completed",
            source: { kind: "delegated_task", taskIds: ["task-1"], childThreadId: "child-1" },
          },
        } as never,
      },
    };
    const completion = (text: string) => [finished, reply("wake-3", 8, text)];
    const quietCompletion = completion("Nothing to report.");
    const coordinatorShown = (entries: ReadonlyArray<TimelineEntry>) =>
      hide(entries, "coordinator", true);
    expect(coordinatorShown(quietCompletion)).toEqual([]);
    const news = completion("Failed");
    expect(coordinatorShown(news)).toEqual(news);
    // Not for a sprint: its quiet completion wake ends where its reply starts, as before.
    expect(hide(quietCompletion, "bot", true)).toEqual([finished]);
  });

  it("drops a quiet wake from its prompt on, keeping a resumed subagent card in the earlier turn", () => {
    const card = item("wake-1", 2, { type: "subagent", status: "completed" });
    const entries = [
      owner("a", 1, "Watch the repo"),
      card,
      wake("wake-1", 3),
      reply("wake-1", 4, "Nothing to report."),
    ];
    expect([...quietRuns(entries, "bot")]).toEqual(["wake-1"]);
    expect(hide(entries, "bot")).toEqual([entries[0], card]);
  });
});
