import { MessageId, RunId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { FORK_BOT_QUIET_REPLY } from "@t3tools/shared/forkBotTags";
import { describe, expect, it } from "vite-plus/test";

import { deriveMessagesTimelineRows } from "~/components/chat/MessagesTimeline.logic";
import { deriveTimelineEntriesFromVisibleTurnItems, type TimelineEntry } from "~/session-logic";

import {
  readyCardLink,
  threadRowLiveState,
  threadRowTurnOf,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import type { ForkThreadLaunch } from "@t3tools/client-runtime/fork-thread-launches";
import { type ForkThreadRow, forkLaunchedThreads } from "./threadLaunch.logic";
import { forkLiveStatusRows } from "../forkWorkingRowLast";
import { legacyWorkReportEntry, SPRINT_HOST, workReportEntry } from "../forkWorkReportFixtures";

/** A reply's thread rows, less the ones an earlier reply keeps only for a merge strip. */
function drawnRows(row: { readonly forkThreadRows?: ReadonlyArray<ForkThreadRow> }) {
  const rows = row.forkThreadRows?.filter((item) => item.kind !== "launch" || !item.mergeOnly);
  return rows?.length === 0 ? undefined : rows;
}

describe("launch rows", () => {
  const at = "2026-11-27T10:00:00.000Z";
  const launchEntry = (id: string, runId: string): TimelineEntry => ({
    id,
    kind: "fork-thread-launch",
    createdAt: at,
    runId: RunId.make(runId),
    launch: {
      title: id,
      threadId: ThreadId.make(`thread-${id}`),
      environmentId: null,
      callStatus: "started",
    } satisfies ForkThreadLaunch,
  });

  it("stacks one run's launches in one row and keeps another run's apart", () => {
    const rows = deriveMessagesTimelineRows({
      timelineEntries: [
        launchEntry("a", "run-1"),
        launchEntry("b", "run-1"),
        launchEntry("c", "run-2"),
      ],
      isWorking: false,
      turnDiffSummaries: [],
      supportsConversationRollback: false,
    });
    const launchRows = rows.filter((row) => row.kind === "fork-thread-launch");
    expect(launchRows.map((row) => row.launches.map((launch) => launch.id))).toEqual([
      ["a", "b"],
      ["c"],
    ]);
  });

  const reply = (id: string, runId: string, text = id): TimelineEntry => ({
    id,
    kind: "message",
    createdAt: at,
    message: {
      id: MessageId.make(id),
      role: "assistant",
      runId: RunId.make(runId),
      text,
      streaming: false,
      createdAt: at,
      updatedAt: at,
    },
  });
  const order = (timelineEntries: TimelineEntry[], forkHosted = false) =>
    deriveMessagesTimelineRows({
      timelineEntries,
      isWorking: false,
      turnDiffSummaries: [],
      supportsConversationRollback: false,
      forkHost: forkHosted ? SPRINT_HOST : null,
    }).flatMap((row) =>
      row.kind === "fork-thread-launch"
        ? [`launch:${row.launches.map((launch) => launch.id).join("+")}`]
        : row.kind === "message"
          ? [
              `reply:${row.message.id}`,
              ...(drawnRows(row) === undefined
                ? []
                : [
                    `in-reply:${drawnRows(row)!
                      .map((item) => (item.kind === "launch" ? item.id : item.label))
                      .join("+")}`,
                  ]),
            ]
          : row.kind === "assistant-meta"
            ? [`actions:${row.message.id}`]
            : [],
    );

  it("hangs a turn's launches, made anywhere in it, under its last reply as one group", () => {
    expect(
      order([
        launchEntry("a", "run-1"),
        reply("starting", "run-1"),
        launchEntry("b", "run-1"),
        reply("started", "run-1"),
      ]),
      // The earlier reply folds into the turn; the one that shows draws the launches, above its
      // own actions, so no separate actions row is split off.
    ).toEqual(["reply:started", "in-reply:a+b"]);
  });

  it("leaves launches in their own turn when it has no reply", () => {
    expect(order([launchEntry("a", "run-1"), reply("other", "run-2")])).toEqual([
      "launch:a",
      "reply:other",
    ]);
  });

  it("moves a launched thread's row to the latest reply that links its chip", () => {
    expect(
      order([
        launchEntry("a", "run-1"),
        reply("started", "run-1"),
        reply("mentions", "run-2", "Its findings ([Land PRs](t3-thread://v1/thread-a)):"),
        reply("other", "run-3", "Unrelated."),
        reply("again", "run-4", "Still on <t3-thread://v1/thread-a>."),
        reply("after", "run-5", "Later."),
      ]),
    ).toEqual([
      "reply:started",
      "reply:mentions",
      "reply:other",
      "reply:again",
      "in-reply:a",
      "reply:after",
    ]);
    // A folded intermediate narration linking the thread does not pull the row onto a terminal reply
    // that does not link it.
    const step: TimelineEntry = {
      id: "step",
      kind: "work",
      createdAt: at,
      entry: { id: "step", createdAt: at, runId: RunId.make("run-2"), label: "read", tone: "tool" },
    };
    expect(
      order([
        launchEntry("a", "run-1"),
        reply("started", "run-1"),
        reply("narration", "run-2", "Checking [Land PRs](t3-thread://v1/thread-a)..."),
        step,
        reply("done", "run-2", "All clear."),
      ]),
    ).toEqual(["reply:started", "in-reply:a", "reply:done"]);
    // While a later turn is still live, its narration does not pull the row back and forth.
    const live = deriveMessagesTimelineRows({
      timelineEntries: [
        launchEntry("a", "run-1"),
        reply("started", "run-1"),
        reply("narration", "run-2", "Checking [Land PRs](t3-thread://v1/thread-a)..."),
      ],
      isWorking: true,
      runningRunId: RunId.make("run-2"),
      turnDiffSummaries: [],
      supportsConversationRollback: false,
    }).flatMap((row) =>
      row.kind === "message"
        ? [
            `reply:${row.message.id}`,
            ...(drawnRows(row) === undefined
              ? []
              : [
                  `in-reply:${drawnRows(row)!
                    .map((item) => (item.kind === "launch" ? item.id : item.label))
                    .join("+")}`,
                ]),
          ]
        : [],
    );
    expect(live).toEqual(["reply:started", "in-reply:a", "reply:narration"]);
  });

  it("marks a row linked under a reply whose text links its thread, and only there", () => {
    const linkedAt = (timelineEntries: TimelineEntry[]) =>
      deriveMessagesTimelineRows({
        timelineEntries,
        isWorking: false,
        turnDiffSummaries: [],
        supportsConversationRollback: false,
      }).flatMap((row) =>
        row.kind === "message" && drawnRows(row) !== undefined
          ? drawnRows(row)!.map((item) => `${row.message.id}:${item.id}:${item.linked === true}`)
          : [],
      );
    expect(
      linkedAt([
        launchEntry("a", "run-1"),
        launchEntry("b", "run-1"),
        reply("started", "run-1", "Started [a](t3-thread://v1/thread-a) and another."),
      ]),
    ).toEqual(["started:a:true", "started:b:false"]);
    // Moved to a later reply that links it, the row is linked there.
    expect(
      linkedAt([
        launchEntry("a", "run-1"),
        reply("started", "run-1"),
        reply("mentions", "run-2", "Its findings ([Land PRs](t3-thread://v1/thread-a)):"),
      ]),
    ).toEqual(["mentions:a:true"]);
  });

  it("leaves each earlier reply about a thread the stretch of time its merge strip answers for", () => {
    const replyAt = (id: string, runId: string, createdAt: string, text: string): TimelineEntry => {
      const entry = reply(id, runId, text);
      return entry.kind === "message"
        ? { ...entry, createdAt, message: { ...entry.message, createdAt } }
        : entry;
    };
    const link = "[a](t3-thread://v1/thread-a)";
    const rows = deriveMessagesTimelineRows({
      timelineEntries: [
        launchEntry("a", "run-1"),
        replyAt("started", "run-1", "2026-11-27T10:01:00.000Z", "Started."),
        replyAt("merged", "run-2", "2026-11-27T10:02:00.000Z", `${link} merged.`),
        replyAt("other", "run-3", "2026-11-27T10:03:00.000Z", "Unrelated."),
        replyAt("recap", "run-4", "2026-11-27T10:04:00.000Z", `As ${link} did.`),
      ],
      isWorking: false,
      turnDiffSummaries: [],
      supportsConversationRollback: false,
    });
    expect(
      rows.flatMap((row) =>
        row.kind !== "message"
          ? []
          : (row.forkThreadRows ?? []).flatMap((item) =>
              item.kind === "launch"
                ? [[row.message.id, item.mergeOnly === true, item.mergeWindow]]
                : [],
            ),
      ),
    ).toEqual([
      ["started", true, { after: null, until: "2026-11-27T10:01:00.000Z" }],
      ["merged", true, { after: "2026-11-27T10:01:00.000Z", until: "2026-11-27T10:02:00.000Z" }],
      ["recap", false, { after: "2026-11-27T10:02:00.000Z", until: null }],
    ]);
  });

  it("moves a launched thread's row to the reply its work report started", () => {
    expect(
      order([
        launchEntry("a", "run-1"),
        launchEntry("b", "run-1"),
        reply("started", "run-1"),
        workReportEntry("thread-a", "run-2"),
        reply("woken", "run-2"),
      ]),
    ).toEqual(["reply:started", "in-reply:b", "reply:woken", "in-reply:a"]);
    // A question answered inline draws the thread in its own wake, so the row stays put — even if
    // the wake's reply also links the thread's chip.
    expect(
      order(
        [
          launchEntry("a", "run-1"),
          reply("started", "run-1"),
          workReportEntry("thread-a", "run-2", "question"),
          reply("woken", "run-2", "Answer [a](t3-thread://v1/thread-a) above."),
        ],
        true,
      ),
    ).toEqual(["reply:started", "in-reply:a", "reply:woken"]);
  });

  it("keeps a launched thread's row under its launch when no later reply refers to it", () => {
    expect(
      order([
        launchEntry("a", "run-1"),
        reply("started", "run-1"),
        reply("other", "run-2", "See [another](t3-thread://v1/thread-elsewhere)."),
        workReportEntry("thread-elsewhere", "run-3"),
        reply("woken", "run-3"),
      ]),
    ).toEqual([
      "reply:started",
      "in-reply:a",
      "reply:other",
      "reply:woken",
      "in-reply:thread-elsewhere finished",
    ]);
  });

  it("draws a report's thread row inside its wake's reply, a quiet wake's in the reply before", () => {
    const tool = (id: string, runId: string): TimelineEntry => ({
      id,
      kind: "work",
      createdAt: at,
      entry: { id, createdAt: at, runId: RunId.make(runId), label: id, tone: "tool" },
    });
    const ask: TimelineEntry = {
      id: "ask",
      kind: "message",
      createdAt: at,
      message: {
        id: MessageId.make("ask"),
        role: "user",
        runId: RunId.make("run-4"),
        text: "ask",
        streaming: false,
        createdAt: at,
        updatedAt: at,
      },
    };
    const shown = (timelineEntries: TimelineEntry[], runningRunId?: string) =>
      deriveMessagesTimelineRows({
        timelineEntries,
        isWorking: runningRunId !== undefined,
        ...(runningRunId === undefined ? {} : { runningRunId: RunId.make(runningRunId) }),
        turnDiffSummaries: [],
        supportsConversationRollback: false,
        forkQuietWakes: "bot",
        forkHost: SPRINT_HOST,
      }).flatMap((row) =>
        row.kind === "work"
          ? row.groupedEntries.map((entry) => `report:${entry.label}`)
          : row.kind === "message"
            ? [
                `${row.message.role}:${row.message.id}`,
                ...(drawnRows(row) ?? []).map((item) =>
                  item.kind === "report" ? `in-reply:${item.label}` : `in-reply:${item.id}`,
                ),
              ]
            : [],
      );
    // Reports sit inside a reply above its actions, once per thread; a question stays
    // its own card, after its wake's reply.
    expect(
      shown([
        workReportEntry("thread-x", "run-1"),
        reply("woken", "run-1"),
        workReportEntry("thread-x", "run-2"),
        reply("quiet-1", "run-2", FORK_BOT_QUIET_REPLY),
        workReportEntry("thread-y", "run-3"),
        reply("quiet-2", "run-3", FORK_BOT_QUIET_REPLY),
        ask,
        reply("answered", "run-4"),
        workReportEntry("thread-z", "run-5"),
        reply("about-z", "run-5"),
        workReportEntry("thread-q", "run-6", "question"),
        reply("asking", "run-6"),
      ]),
    ).toEqual([
      "assistant:woken",
      "in-reply:thread-x finished",
      "in-reply:thread-y finished",
      "user:ask",
      "assistant:answered",
      "assistant:about-z",
      "in-reply:thread-z finished",
      "assistant:asking",
      "report:thread-q has a question",
    ]);
    // While its wake runs, a report stays where the wake starts, so the row cannot move along
    // with each new reply.
    const woken = [workReportEntry("thread-z", "run-1"), reply("first", "run-1")];
    expect(shown(woken, "run-1")).toEqual(["report:thread-z finished", "assistant:first"]);
    // A quiet wake's report never joins a reply across another turn's rows.
    expect(
      shown([
        reply("before", "run-1"),
        tool("failed-step", "run-2"),
        workReportEntry("thread-y", "run-3"),
        reply("quiet", "run-3", FORK_BOT_QUIET_REPLY),
      ]),
    ).toContain("report:thread-y finished");
  });

  it("keeps a running turn's launches under its working line until it ends", () => {
    const run2 = RunId.make("run-2");
    const step = (id: string): TimelineEntry => ({
      id,
      kind: "work",
      createdAt: at,
      entry: {
        id,
        createdAt: at,
        runId: run2,
        label: id,
        tone: "tool",
        itemType: "command_execution",
        toolLifecycleStatus: "completed",
      },
    });
    const turn = [step("read"), launchEntry("b", "run-2"), step("edit"), launchEntry("c", "run-2")];
    const rows = (
      flags: {
        readonly entries?: TimelineEntry[];
        readonly status?: "running" | "completed" | "interrupted";
        readonly turnEnded?: boolean;
        readonly expanded?: boolean;
        readonly toolCallVisibility?: "hideAll";
        readonly forkHosted?: boolean;
        readonly forkLiveReplyHold?: "all" | "chunks" | undefined;
        readonly forkShowLatestHeldReply?: boolean;
      } = {},
    ) => {
      const status = flags.status ?? "running";
      const running = status === "running";
      return forkLiveStatusRows(
        deriveMessagesTimelineRows({
          timelineEntries: [
            launchEntry("a", "run-1"),
            reply("started", "run-1"),
            ...(flags.entries ?? turn),
          ],
          isWorking: running,
          runningRunId: running ? run2 : null,
          latestRun: {
            runId: run2,
            status,
            startedAt: at,
            completedAt: running ? null : at,
            turnEnded: flags.turnEnded ?? !running,
          },
          expandedRunIds: new Set(
            status === "interrupted" && flags.expanded !== false ? [run2] : [],
          ),
          toolCallVisibility: flags.toolCallVisibility ?? "showAll",
          turnDiffSummaries: [],
          supportsConversationRollback: false,
          forkHost: flags.forkHosted === false ? null : SPRINT_HOST,
          forkLiveReplyHold: "forkLiveReplyHold" in flags ? flags.forkLiveReplyHold : "all",
          forkShowLatestHeldReply: flags.forkShowLatestHeldReply ?? false,
        }),
        flags.forkShowLatestHeldReply,
      ).map((row) => {
        const launches =
          row.kind === "fork-thread-launch"
            ? row.launches
            : row.kind === "message"
              ? drawnRows(row)
              : undefined;
        return [row.kind, ...(launches?.map((launch) => launch.id) ?? [])].join(" ");
      });
    };
    const earlier = "message a";
    const live = ["working", "fork-thread-launch b c"];
    // The turn's steps stay one group, folded into the line, whatever lands after a launch.
    expect(rows()).toEqual([earlier, ...live]);
    expect(rows({ entries: turn.slice(0, 2) })).toEqual([
      earlier,
      "working",
      "fork-thread-launch b",
    ]);
    // Replies that show mid-turn (NoeyLessZen, Find, a turn waiting on the owner) never take them.
    const said = [...turn, reply("said", "run-2"), step("test")];
    for (const forkLiveReplyHold of ["all", "chunks", undefined] as const) {
      expect(rows({ entries: said, forkLiveReplyHold }).slice(-2)).toEqual(live);
    }
    expect(rows({ entries: said, forkShowLatestHeldReply: true }).slice(-2)).toEqual(live);
    // A plain thread's too.
    expect(rows({ forkHosted: false })).toEqual([earlier, ...live]);

    const done = rows({ entries: [...turn, reply("done", "run-2")], status: "completed" });
    expect(done.at(-1)).toBe("message b c");
    expect(done.filter((row) => row.includes("b c"))).toHaveLength(1);
    // Stopped before a reply: after the opened steps, which stay the one group they were.
    expect(rows({ status: "interrupted" })).toEqual([
      earlier,
      "turn-fold",
      "work-toggle",
      "fork-thread-launch b c",
    ]);
    // What it said before more steps was no reply, whether or not those steps show.
    const stop = {
      id: "stop",
      kind: "event",
      createdAt: at,
      projectedItem: {
        sourceItemId: "stop",
        item: { id: "stop", runId: run2, type: "run_interrupt_result", status: "completed" },
      },
    } as unknown as TimelineEntry;
    const blank = reply("blank", "run-2", "");
    for (const shown of [{}, { toolCallVisibility: "hideAll" }] as const) {
      const cut = rows({ entries: [...said, blank, stop], status: "interrupted", ...shown });
      expect(cut.at(-1)).toBe("fork-thread-launch b c");
    }
    // Until it settles, that turn keeps them under the line; a reply past the stop takes them.
    expect(rows({ entries: [...said, stop], turnEnded: true }).slice(-2)).toEqual(live);
    const answered = [...turn, stop, reply("done", "run-2")];
    expect(rows({ entries: answered, status: "completed" })).toContain("message b c");
    // Nor does the closed fold of the work after a steer drop below them.
    const steer = reply("steer", "run-2") as Extract<TimelineEntry, { kind: "message" }>;
    const steered = rows({
      entries: [
        ...turn,
        { ...steer, message: { ...steer.message, role: "user", inputIntent: "steer" } },
        step("test"),
      ],
      status: "interrupted",
      expanded: false,
    });
    expect(steered.slice(-2)).toEqual(["turn-fold", "fork-thread-launch b c"]);
    // A steer still waiting on the provider reads above the line and its threads.
    const waiting: TimelineEntry = {
      ...steer,
      optimistic: true,
      message: { ...steer.message, role: "user", inputIntent: "steer" },
    };
    expect(rows({ entries: [...turn, waiting] })).toEqual([earlier, "message", ...live]);
    // Ended with no reply but not settled: still under the line. A call sent twice shows once.
    const again = { ...launchEntry("b", "run-2"), id: "b-again" };
    expect(rows({ entries: [...turn, again], turnEnded: true }).slice(-2)).toEqual(live);
  });

  it("shows a launched thread once: its later turn reports add no second row", () => {
    const read: TimelineEntry = {
      id: "read",
      kind: "work",
      createdAt: at,
      entry: { id: "read", createdAt: at, runId: RunId.make("run-1"), label: "read", tone: "tool" },
    };
    const shown = (wakes: TimelineEntry[], runningRunId: string, forkHosted = true) =>
      deriveMessagesTimelineRows({
        timelineEntries: [read, launchEntry("a", "run-1"), reply("started", "run-1"), ...wakes],
        isWorking: true,
        runningRunId: RunId.make(runningRunId),
        turnDiffSummaries: [],
        supportsConversationRollback: false,
        forkHost: forkHosted ? SPRINT_HOST : null,
      }).flatMap((row) =>
        row.kind === "work"
          ? row.groupedEntries.flatMap((entry) =>
              entry.itemType === "notification" ? [entry.label] : [],
            )
          : row.kind === "message"
            ? (drawnRows(row)?.map((launch) => launch.id) ?? [])
            : row.kind === "turn-fold" || row.kind === "working"
              ? [row.id]
              : [],
      );
    // The launched thread finished a turn, twice, once reported by an older server that names it
    // only in the id. Each notice still starts its wake, so the launching turn keeps its fold, its
    // reply keeps the one row, and the working row sits below it.
    expect(
      shown(
        [workReportEntry("thread-a", "run-2"), legacyWorkReportEntry("thread-a", "run-3")],
        "run-3",
      ),
    ).toEqual(["turn-fold:run-1", "a", "working-indicator-row"]);
    // A question keeps its card where the conversation answers inline; elsewhere only the row.
    const asked = [workReportEntry("thread-a", "run-2", "question")];
    expect(shown(asked, "run-2")).toEqual([
      "turn-fold:run-1",
      "a",
      "thread-a has a question",
      "working-indicator-row",
    ]);
    expect(shown(asked, "run-2", false)).toEqual(["turn-fold:run-1", "a", "working-indicator-row"]);
    // A thread never launched here keeps its report row.
    expect(shown([workReportEntry("thread-elsewhere", "run-2")], "run-2")).toEqual([
      "turn-fold:run-1",
      "a",
      "thread-elsewhere finished",
      "working-indicator-row",
    ]);
  });

  it("draws a thread once, under its latest report's reply, whether or not its launch is loaded", () => {
    const reports = [
      reply("start", "run-1"),
      workReportEntry("thread-a", "run-2"),
      reply("r2", "run-2"),
      workReportEntry("thread-a", "run-3"),
      reply("r3", "run-3"),
      workReportEntry("thread-a", "run-4"),
      reply("r4", "run-4"),
    ];
    expect(order(reports, true)).toEqual([
      "reply:start",
      "reply:r2",
      "reply:r3",
      "reply:r4",
      "in-reply:thread-a finished",
    ]);
    expect(order([launchEntry("a", "run-1"), ...reports], true)).toEqual([
      "reply:start",
      "reply:r2",
      "reply:r3",
      "reply:r4",
      "in-reply:a",
    ]);
    // A question or approval keeps its card where it was, and hides no finished report.
    const asked = workReportEntry("thread-a", "run-5", "question");
    const approval = workReportEntry("thread-a", "run-6", "approval");
    for (const keepRequestReports of [true, false]) {
      const { hiddenReportIds } = forkLaunchedThreads(
        [...reports, asked, approval],
        keepRequestReports,
      );
      expect([...hiddenReportIds]).toEqual([reports[1]!.id, reports[3]!.id]);
    }
  });

  describe("a question or approval card", () => {
    const step = (id: string, runId: string): TimelineEntry => ({
      id,
      kind: "work",
      createdAt: at,
      entry: { id, createdAt: at, runId: RunId.make(runId), label: id, tone: "tool" },
    });
    const shown = (
      timelineEntries: TimelineEntry[],
      options: Partial<Parameters<typeof deriveMessagesTimelineRows>[0]> = {},
    ) =>
      deriveMessagesTimelineRows({
        timelineEntries,
        isWorking: false,
        turnDiffSummaries: [],
        supportsConversationRollback: false,
        forkQuietWakes: "bot",
        forkHost: SPRINT_HOST,
        ...options,
      }).flatMap((row) => {
        if (row.kind === "message") return [row.message.id];
        if (row.kind !== "work") return [row.kind];
        return row.groupedEntries.map((entry) => entry.label);
      });

    const mockup = (runId: string): TimelineEntry => ({
      id: `mockup-${runId}`,
      kind: "html-render",
      createdAt: at,
      runId: RunId.make(runId),
      htmlRender: {} as never,
    });

    it("comes after its own wake's reply and that reply's images", () => {
      const entries = [
        workReportEntry("a", "run-1", "question"),
        reply("about a", "run-1"),
        mockup("run-1"),
        workReportEntry("b", "run-2", "approval"),
        reply("about b", "run-2"),
      ];
      expect(shown(entries)).toEqual([
        "about a",
        "html-render",
        "a has a question",
        "about b",
        "b needs an approval",
      ]);
      // The next wake's picture, with nothing drawn between, is not this question's.
      const next = [mockup("run-2"), reply("about z", "run-2")];
      expect(shown([...entries.slice(0, 2), ...next])).toEqual([
        "about a",
        "a has a question",
        "html-render",
        "about z",
      ]);
      // Elsewhere the notice is no card, and starts its turn.
      expect(shown(entries, { forkHost: null })[0]).toBe("a has a question");
    });

    it("shows under a quiet wake and above a working one's status, opened or not", () => {
      const asked = [
        workReportEntry("a", "run-1", "question"),
        reply("quiet", "run-1", FORK_BOT_QUIET_REPLY),
        workReportEntry("b", "run-2", "question"),
      ];
      expect(shown(asked.slice(0, 2))).toEqual(["a has a question"]);
      const live = {
        isWorking: true,
        runningRunId: RunId.make("run-2"),
        forkLiveReplyHold: "all" as const,
      };
      const cards = ["a has a question", "b has a question", "working"];
      const working = [...asked, reply("so far", "run-2"), step("read", "run-2")];
      expect(shown(asked, live)).toEqual([...cards, "thinking"]);
      expect(shown(working, live)).toEqual([...cards, "work-live"]);
      // A steer still waiting on the provider stays last.
      const waiting = reply("wait", "run-2") as Extract<TimelineEntry, { kind: "message" }>;
      const steer: TimelineEntry = {
        ...waiting,
        optimistic: true,
        message: { ...waiting.message, role: "user", inputIntent: "steer" },
      };
      expect(shown([...working, steer], live)).toEqual([...cards, "work-live", "wait"]);
      // A picture it shows meanwhile already reads first.
      const pictured = shown([...asked, mockup("run-2")], live);
      expect(pictured.indexOf("html-render")).toBeLessThan(pictured.indexOf("b has a question"));
      const groupId = deriveMessagesTimelineRows({
        timelineEntries: working,
        turnDiffSummaries: [],
        supportsConversationRollback: false,
        forkHost: SPRINT_HOST,
        ...live,
      }).flatMap((row) => (row.kind === "work-live" ? [row.groupId] : []));
      expect(shown(working, { ...live, expandedWorkGroupIds: new Set(groupId) })).toEqual([
        ...cards,
        "work-live",
        "read",
      ]);
    });
  });

  it("moves the launch row across visible wakes while quiet wakes drop launched reports and keep unlaunched latest", () => {
    const rows = deriveMessagesTimelineRows({
      timelineEntries: [
        launchEntry("a", "run-1"),
        reply("started", "run-1"),
        workReportEntry("thread-elsewhere", "run-2"),
        reply("quiet-1", "run-2", FORK_BOT_QUIET_REPLY),
        workReportEntry("thread-elsewhere", "run-3"),
        reply("quiet-2", "run-3", FORK_BOT_QUIET_REPLY),
        workReportEntry("thread-a", "run-4"),
        reply("ready", "run-4"),
        workReportEntry("thread-a", "run-5"),
        reply("quiet-3", "run-5", FORK_BOT_QUIET_REPLY),
      ],
      isWorking: false,
      turnDiffSummaries: [],
      supportsConversationRollback: false,
      forkQuietWakes: "bot",
      forkHost: SPRINT_HOST,
    });
    // The moved launch stays on the later reply's forkThreadRows (where ForkThreadRowList draws
    // kind="launch" and ForkThreadReadyToMerge), never on the launch reply or as a report row.
    const startedRow = rows.find((row) => row.kind === "message" && row.message.id === "started");
    const readyRow = rows.find((row) => row.kind === "message" && row.message.id === "ready");
    const launchesOf = (row: (typeof rows)[number] | undefined) =>
      row?.kind === "message" ? drawnRows(row)?.filter((item) => item.kind === "launch") : null;
    expect(launchesOf(startedRow)).toEqual([]);
    expect(launchesOf(readyRow)).toMatchObject([
      {
        kind: "launch",
        id: "a",
        launch: {
          title: "a",
          threadId: ThreadId.make("thread-a"),
          environmentId: null,
          callStatus: "started",
        },
      },
    ]);
    // Unlaunched thread keeps only its latest quiet-wake report via lastThreadReportIds; launched
    // thread's reports (visible or quiet) draw no report row. The kept one joins the reply before it.
    const reportIds = rows.flatMap((row) =>
      row.kind === "work"
        ? row.groupedEntries.flatMap((entry) =>
            entry.itemType === "notification" ? [entry.id] : [],
          )
        : row.kind === "message"
          ? (drawnRows(row) ?? []).flatMap((item) =>
              item.kind === "report" ? [`${row.message.id}:${item.id}`] : [],
            )
          : [],
    );
    expect(reportIds).toEqual([`started:${workReportEntry("thread-elsewhere", "run-3").id}`]);
  });
});

describe("threadRowLiveState", () => {
  const link = (number: number, snapshot: object) =>
    ({
      host: "h",
      repository: "o/r",
      number,
      url: `https://h/o/r/pull/${number}`,
      source: "created",
      linkedAt: "2026-11-27T10:00:00.000Z",
      snapshot,
      stack: null,
    }) as never;
  const ready = link(558, {
    state: "open",
    isDraft: false,
    checksState: "passing",
    mergeability: "mergeable",
  });
  const failing = link(559, { state: "open", isDraft: false, checksState: "failing" });
  const review = {
    taskId: "task-1",
    kind: "subagent",
    // oxlint-disable-next-line t3code/no-untranslated-copy -- a fixture, not copy
    description: "Neon review: sprint start page",
  } as const;
  const read = (
    status: Parameters<typeof threadRowTurnOf>[0],
    pendingBackgroundTasks: ReadonlyArray<typeof review> = [],
    runtime = "idle",
    archivedAt: string | null = null,
  ) => {
    const state = threadRowLiveState(
      {
        pullRequests: [ready, failing],
        branch: null,
        pendingBackgroundTasks,
        runtime: { status: runtime },
        archivedAt,
      },
      threadRowTurnOf(status),
    );
    return {
      activity: state.activity,
      readyUrl: state.ready?.url ?? null,
    };
  };

  it("says ready to merge only once the thread is idle with nothing in the background", () => {
    expect(read("ready")).toEqual({
      activity: null,
      readyUrl: "https://h/o/r/pull/558",
    });
    // A review still running can change the PR, so it says that instead.
    expect(read("ready", [review])).toEqual({
      activity: "Running neon review",
      readyUrl: null,
    });
    // A watch on its PR waits on the owner's merge, so it neither shows nor holds ready back.
    const watch = {
      taskId: "pull-request-watch:h/o/r#558",
      kind: "monitor",
      // oxlint-disable-next-line t3code/no-untranslated-copy -- a fixture, not copy
      description: "Watching pull request #558",
    } as const;
    expect(read("waiting", [watch as never])).toEqual(read("ready"));
    // A dev server it left up never changes the PR: it shows, and ready stands.
    // oxlint-disable-next-line t3code/no-untranslated-copy -- a fixture, not copy
    const devServer = { taskId: "task-2", kind: "command", description: "vp run dev" } as const;
    expect(read("ready", [devServer as never])).toEqual({
      ...read("ready"),
      activity: "Running dev server",
    });
    // "waiting" is also a turn blocked on a thread wait, still at work.
    const busy = { activity: null, readyUrl: null };
    expect(read("waiting", [watch as never], "running")).toEqual(busy);
    expect(read("working")).toEqual(busy);
    expect(read(null)).toEqual(busy);
    // An archived thread takes no message: it says so and offers no merge.
    expect(read("ready", [], "idle", "2026-11-28T00:00:00.000Z")).toEqual({
      activity: "Archived",
      readyUrl: null,
    });
  });

  it("keeps the ready-to-merge card once it showed, while its PR stays open", () => {
    const seen = new Set<string>();
    const card = (
      pr: typeof ready,
      status: Parameters<typeof threadRowTurnOf>[0],
      settledOverride: "settled" | "active" | null = null,
    ) =>
      readyCardLink(
        threadRowLiveState(
          {
            pullRequests: [pr],
            settledOverride,
            branch: null,
            pendingBackgroundTasks: [],
            runtime: { status: "idle" },
          },
          threadRowTurnOf(status),
        ),
        seen,
      )?.url ?? null;
    const rerun = link(558, {
      state: "open",
      isDraft: false,
      checksState: "pending",
      mergeability: "mergeable",
    });
    // Never read ready: no card.
    expect(card(rerun, "ready")).toBeNull();
    expect(card(ready, "ready")).toBe("https://h/o/r/pull/558");
    expect(card(ready, "ready", "settled")).toBeNull();
    expect(card(ready, "ready", "active")).toBe("https://h/o/r/pull/558");
    // A push re-runs its checks while the thread works: the card stays, and Merge waits.
    expect(card(rerun, "working")).toBe("https://h/o/r/pull/558");
    expect(card(link(558, { state: "merged", isDraft: false }), "ready")).toBeNull();
  });

  it("offers no merge for a ready PR the thread only watches", () => {
    const watched = {
      ...(ready as object),
      source: "agent",
      snapshot: { ...(ready as { snapshot: object }).snapshot, headBranch: "t3/other-thread" },
    } as never;
    const card = (branch: string | null) =>
      readyCardLink(
        threadRowLiveState(
          {
            pullRequests: [watched],
            branch,
            pendingBackgroundTasks: [],
            runtime: { status: "idle" },
          },
          threadRowTurnOf("ready"),
        ),
        new Set(),
      )?.url ?? null;
    expect(card("t3/fable-review")).toBeNull();
    // Opened from a shell and then linked, it is on the thread's own branch: the thread's to merge.
    expect(card("t3/other-thread")).toBe("https://h/o/r/pull/558");
  });
});

describe("a host's launch calls in the entries", () => {
  const runId = RunId.make("launch-run");
  const at = (second: number) =>
    DateTime.makeUnsafe(`2026-11-28T12:00:${String(second).padStart(2, "0")}.000Z`);
  const item = (id: string, second: number) => ({
    id: TurnItemId.make(id),
    threadId: ThreadId.make("sprint"),
    runId,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: second,
    status: "completed" as const,
    title: null,
    startedAt: at(second),
    completedAt: at(second),
    updatedAt: at(second),
  });
  const launch = (
    id: string,
    second: number,
    status: OrchestrationV2TurnItem["status"],
    output?: unknown,
  ): OrchestrationV2TurnItem => ({
    ...item(id, second),
    status,
    type: "dynamic_tool",
    toolName: "mcp__t3-code__t3_thread_launch",
    // oxlint-disable-next-line t3code/no-untranslated-copy -- a fixture, not copy
    input: { title: "Fewer pushes", message: "Trim the push logic" },
    ...(output === undefined ? {} : { output }),
  });
  const entries = (calls: ReadonlyArray<OrchestrationV2TurnItem>, forkLaunchesOnlyStarted = true) =>
    deriveTimelineEntriesFromVisibleTurnItems({
      forkLaunchesOnlyStarted,
      visibleTurnItems: [
        {
          ...item("prompt", 0),
          type: "user_message",
          messageId: MessageId.make("prompt"),
          inputIntent: "turn_start",
          // oxlint-disable-next-line t3code/no-untranslated-copy -- a fixture, not copy
          text: "Start it",
          createdBy: "user",
          creationSource: "server",
          attachments: [],
        } satisfies OrchestrationV2TurnItem,
        ...calls,
        {
          ...item("reply", 9),
          type: "assistant_message",
          messageId: MessageId.make("reply"),
          // oxlint-disable-next-line t3code/no-untranslated-copy -- a fixture, not copy
          text: "Started it.",
          streaming: false,
        } satisfies OrchestrationV2TurnItem,
      ].map((turnItem) => ({
        position: turnItem.ordinal,
        visibility: "local" as const,
        sourceThreadId: turnItem.threadId,
        sourceItemId: turnItem.id,
        item: turnItem,
      })),
      optimisticMessages: [],
    });
  const rows = (timelineEntries: ReadonlyArray<TimelineEntry>, expanded: boolean) =>
    deriveMessagesTimelineRows({
      timelineEntries,
      latestRun: {
        runId,
        status: "completed",
        startedAt: DateTime.formatIso(at(0)),
        completedAt: DateTime.formatIso(at(9)),
      },
      ...(expanded ? { expandedRunIds: new Set([runId]) } : {}),
      isWorking: false,
      turnDiffSummaries: [],
      supportsConversationRollback: false,
    }).flatMap((row) =>
      row.kind === "work"
        ? row.groupedEntries.map((entry) => `step:${entry.id}`)
        : row.kind === "message"
          ? [
              `${row.kind}:${row.message.id}`,
              ...(drawnRows(row) ?? []).map((l) => `in-reply:${l.id}`),
            ]
          : row.kind === "fork-thread-launch"
            ? row.launches.map((l) => `launch:${l.id}`)
            : [row.kind],
    );

  it("folds a failed attempt into the turn's work log and keeps the retry's row", () => {
    const calls = [
      launch("failed", 1, "failed", "InputValidationError: JSON parse failed"),
      launch("retry", 2, "completed", { threadId: "thread-1" }),
    ];
    // A plain thread still draws the failed attempt under the reply.
    expect(rows(entries(calls, false), false)).toEqual([
      "message:prompt",
      "message:reply",
      "in-reply:failed",
      "in-reply:retry",
    ]);
    const hosted = entries(calls);
    expect(rows(hosted, false)).toEqual([
      "message:prompt",
      "turn-fold",
      "message:reply",
      "in-reply:retry",
    ]);
    expect(rows(hosted, true)).toEqual([
      "message:prompt",
      "turn-fold",
      "step:failed",
      "message:reply",
      "in-reply:retry",
    ]);
  });

  it("keeps a running call a step until it starts its thread", () => {
    const kind = (status: OrchestrationV2TurnItem["status"], output?: unknown) =>
      entries([launch("call", 1, status, output)]).find((entry) => entry.id === "call")?.kind;
    expect(kind("running")).toBe("work");
    expect(kind("completed", { threadId: "thread-1" })).toBe("fork-thread-launch");
  });
});
