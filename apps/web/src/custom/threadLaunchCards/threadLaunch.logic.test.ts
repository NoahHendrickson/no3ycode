import {
  MessageId,
  NodeId,
  type OrchestrationV2TurnItem,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { FORK_BOT_QUIET_REPLY } from "@t3tools/shared/forkBotTags";
import { describe, expect, it } from "vite-plus/test";

import { deriveMessagesTimelineRows } from "~/components/chat/MessagesTimeline.logic";
import { deriveTimelineEntriesFromVisibleTurnItems, type TimelineEntry } from "~/session-logic";

import {
  threadPullRequestStage,
  readyCardLink,
  threadRowLiveState,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import {
  type ForkThreadLaunch,
  forkThreadLaunchFromToolItem,
  threadLaunchActivityLine,
  threadMergeRequestText,
} from "@t3tools/client-runtime/fork-thread-launches";
import { threadRowTurnOf } from "./threadLaunch.logic";
import {
  forkDelegatedQuestionOf,
  forkWorkReportRequestId,
  forkWorkReportKey,
  forkWorkReportOf,
  forkWorkReportRequestKind,
  forkWorkReportThreadId,
} from "@t3tools/client-runtime/fork-work-reports";
import {
  childRequestPendingOf,
  pendingRequestFor,
} from "@t3tools/client-runtime/fork-child-requests";
import { legacyWorkReportEntry, workReportEntry } from "../forkWorkReportFixtures";

describe("forkThreadLaunchFromToolItem", () => {
  const input = { title: "Optimize images", message: "Swap the hero to next/image" };
  it.each([
    {
      name: "a finished Claude call",
      item: {
        toolName: "mcp__t3-code__t3_thread_launch",
        input,
        output: { threadId: "thread-1" },
        status: "completed" as const,
      },
      launch: {
        title: "Optimize images",
        threadId: "thread-1",
        environmentId: null,
        callStatus: "started",
      },
    },
    {
      name: "a Codex call to another machine, still running",
      item: {
        toolName: "t3-code.t3_thread_launch",
        input: { ...input, environmentId: "env-2" },
        status: "running" as const,
      },
      launch: {
        title: "Optimize images",
        threadId: null,
        environmentId: "env-2",
        callStatus: "starting",
      },
    },
    {
      name: "a call that failed",
      item: {
        toolName: "mcp__t3-code__t3_thread_launch",
        input,
        output: { isError: true },
        status: "completed" as const,
      },
      launch: {
        title: "Optimize images",
        threadId: null,
        environmentId: null,
        callStatus: "failed",
      },
    },
    {
      name: "an input cut down on the wire",
      item: {
        toolName: "mcp__t3-code__t3_thread_launch",
        input: { summary: "…", truncated: true },
        output: { threadId: "thread-1" },
        status: "completed" as const,
      },
      launch: { title: null, threadId: "thread-1", environmentId: null, callStatus: "started" },
    },
  ])("reads $name", ({ item, launch }) => {
    expect(forkThreadLaunchFromToolItem(item)).toEqual(launch);
  });

  it("ignores other tools", () => {
    expect(
      forkThreadLaunchFromToolItem({
        toolName: "mcp__t3-code__t3_thread_send",
        input,
        status: "completed",
      }),
    ).toBeUndefined();
  });
});

describe("threadLaunchActivityLine", () => {
  it.each([
    ["Reading the nav and footer components", "Reading the nav and footer components"],
    ["\n\n## Plan\nStep one", "Plan"],
    ["**`CustomerLogos.tsx`** is done", "CustomerLogos.tsx is done"],
    ["- See [the PR](https://example.com/1)", "See the PR"],
    ["```ts\nconst a = 1;", "const a = 1;"],
    ["   ", null],
    [null, null],
  ])("reads %j as %j", (text, line) => {
    expect(threadLaunchActivityLine(text)).toBe(line);
  });
});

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
      forkHosted,
    }).flatMap((row) =>
      row.kind === "fork-thread-launch"
        ? [`launch:${row.launches.map((launch) => launch.id).join("+")}`]
        : row.kind === "message"
          ? [
              `reply:${row.message.id}`,
              ...(row.forkThreadRows === undefined
                ? []
                : [
                    `in-reply:${row.forkThreadRows.map((item) => (item.kind === "launch" ? item.id : item.label)).join("+")}`,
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

  it("leaves launches where they were in a turn with no reply", () => {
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
            ...(row.forkThreadRows === undefined
              ? []
              : [
                  `in-reply:${row.forkThreadRows.map((item) => (item.kind === "launch" ? item.id : item.label)).join("+")}`,
                ]),
          ]
        : [],
    );
    expect(live).toEqual(["reply:started", "in-reply:a", "reply:narration"]);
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
        forkHosted: true,
      }).flatMap((row) =>
        row.kind === "work"
          ? row.groupedEntries.map((entry) => `report:${entry.label}`)
          : row.kind === "message"
            ? [
                `${row.message.role}:${row.message.id}`,
                ...(row.forkThreadRows ?? []).map((item) =>
                  item.kind === "report" ? `in-reply:${item.label}` : `in-reply:${item.id}`,
                ),
              ]
            : [],
      );
    // Reports sit inside a reply above its actions, once per thread; a question stays the card
    // that opens its wake.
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
      "report:thread-q has a question",
      "assistant:asking",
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

  it("holds a sprint turn's started launches while its replies are held", () => {
    const run2 = RunId.make("run-2");
    const step = (id: string): TimelineEntry => ({
      id,
      kind: "work",
      createdAt: at,
      entry: { id, createdAt: at, runId: run2, label: id, tone: "tool" },
    });
    const rows = (flags: {
      readonly turnEnded?: boolean;
      readonly forkHosted?: boolean;
      readonly forkLiveReplyHold?: "all" | "chunks" | undefined;
      readonly forkShowLatestHeldReply?: boolean;
    }) =>
      deriveMessagesTimelineRows({
        timelineEntries: [
          launchEntry("a", "run-1"),
          reply("started", "run-1"),
          step("read"),
          launchEntry("b", "run-2"),
          step("edit"),
        ],
        isWorking: true,
        runningRunId: run2,
        latestRun: {
          runId: run2,
          status: "running",
          startedAt: at,
          completedAt: null,
          turnEnded: flags.turnEnded ?? false,
        },
        turnDiffSummaries: [],
        supportsConversationRollback: false,
        forkHosted: flags.forkHosted ?? true,
        forkLiveReplyHold: "forkLiveReplyHold" in flags ? flags.forkLiveReplyHold : "all",
        forkShowLatestHeldReply: flags.forkShowLatestHeldReply ?? false,
      }).flatMap((row) =>
        row.kind === "fork-thread-launch"
          ? row.launches.map((launch) => launch.id)
          : row.kind === "message"
            ? (row.forkThreadRows?.map((launch) => launch.id) ?? [])
            : row.kind === "work" || row.kind === "work-live"
              ? ["steps"]
              : [],
      );
    // An earlier turn's row stays; the running turn's waits, and its steps stay one group.
    expect(rows({})).toEqual(["a", "steps"]);
    expect(rows({ turnEnded: true })).toContain("b");
    // Where its reply shows (Find open, a live stream, a turn waiting on the owner), so does it.
    expect(rows({ forkLiveReplyHold: undefined })).toContain("b");
    expect(rows({ forkLiveReplyHold: "chunks" })).toContain("b");
    expect(rows({ forkShowLatestHeldReply: true })).toContain("b");
    // A plain thread draws it at once.
    expect(rows({ forkHosted: false })).toContain("b");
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
        forkHosted,
      }).flatMap((row) =>
        row.kind === "work"
          ? row.groupedEntries.flatMap((entry) =>
              entry.itemType === "notification" ? [entry.label] : [],
            )
          : row.kind === "message"
            ? (row.forkThreadRows?.map((launch) => launch.id) ?? [])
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
    // A question keeps its card where the conversation answers inline; a Petal draws only the row.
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
      forkHosted: true,
    });
    // The moved launch stays on the later reply's forkThreadRows (where ForkThreadRowList draws
    // kind="launch" and ForkThreadReadyToMerge), never on the launch reply or as a report row.
    const startedRow = rows.find((row) => row.kind === "message" && row.message.id === "started");
    const readyRow = rows.find((row) => row.kind === "message" && row.message.id === "ready");
    const launchesOf = (row: (typeof rows)[number] | undefined) =>
      row?.kind === "message" ? row.forkThreadRows?.filter((item) => item.kind === "launch") : null;
    expect(launchesOf(startedRow)).toEqual([]);
    expect(launchesOf(readyRow)).toEqual([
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
          ? (row.forkThreadRows ?? []).flatMap((item) =>
              item.kind === "report" ? [`${row.message.id}:${item.id}`] : [],
            )
          : [],
    );
    expect(reportIds).toEqual([`started:${workReportEntry("thread-elsewhere", "run-3").id}`]);
  });
});

describe("threadPullRequestStage", () => {
  const open = { state: "open", isDraft: false } as const;
  it.each([
    ["nothing synced yet", null, null],
    ["a draft, whatever its checks", { ...open, isDraft: true, checksState: "failing" }, "draft"],
    ["failing checks", { ...open, checksState: "failing" }, "checks-failing"],
    ["running checks", { ...open, checksState: "pending" }, "checks-running"],
    ["a mergeable PR", { ...open, checksState: "passing", mergeability: "mergeable" }, "ready"],
    [
      "changes requested",
      {
        ...open,
        checksState: "passing",
        mergeability: "mergeable",
        reviewDecision: "changes-requested",
      },
      null,
    ],
    ["a conflict", { ...open, checksState: "passing", mergeability: "conflicting" }, null],
    ["merged", { state: "merged", isDraft: false, checksState: "failing" }, "merged"],
    ["closed", { state: "closed", isDraft: false }, "closed"],
  ])("reads %s", (_name, snapshot, stage) => {
    expect(threadPullRequestStage(snapshot as never)).toBe(stage);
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
    const card = (pr: typeof ready, status: Parameters<typeof threadRowTurnOf>[0]) =>
      readyCardLink(
        threadRowLiveState(
          { pullRequests: [pr], pendingBackgroundTasks: [], runtime: { status: "idle" } },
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
    // A push re-runs its checks while the thread works: the card stays, and Merge waits.
    expect(card(rerun, "working")).toBe("https://h/o/r/pull/558");
    expect(card(link(558, { state: "merged", isDraft: false }), "ready")).toBeNull();
  });
});

describe("threadMergeRequestText", () => {
  it("asks the owning thread to check once more, then merge the PR it names by its method", () => {
    const url = "https://github.com/NoahHendrickson/no3ycode/pull/572";
    const text = threadMergeRequestText({ number: 572, url }, "squash");
    expect(text.startsWith(`Merge PR #572 (${url}). The owner approved it.`)).toBe(true);
    expect(text).toContain("Do one last check first");
    expect(text).toContain("merge it (merge method: squash)");
    expect(text).toContain("report back instead of merging");
  });
});

describe("work report notifications", () => {
  const itemId = (messageId: string) => `turn-item:message:${encodeURIComponent(messageId)}`;

  it("reads the server's named thread and request first, and an older report from its id", () => {
    const id = itemId("message:fork-bot-work-report:mcp:t1:request-1");
    const named = forkWorkReportOf({
      id,
      summary: "Rate limiting waits for you",
      source: {
        kind: "system",
        forkWorkReport: {
          threadId: ThreadId.make("mcp:t1"),
          request: { id: RuntimeRequestId.make("request-1"), kind: "approval" },
        },
      },
    });
    expect(named).toEqual({ key: "mcp:t1:request-1", threadId: "mcp:t1", requestKind: "approval" });
    expect(forkWorkReportRequestId(named!.key, "mcp:t1")).toBe("request-1");
    expect(
      forkWorkReportOf({ id, summary: "Rate limiting has a question", source: { kind: "system" } }),
    ).toEqual({ key: "mcp:t1:request-1", threadId: null, requestKind: "question" });
    expect(
      forkWorkReportOf({ id: "turn-item:provider:x", summary: "x", source: { kind: "system" } }),
    ).toBeNull();
  });

  it("names the reporting thread, even one whose id holds colons", () => {
    const key = forkWorkReportKey(
      itemId(
        "message:fork-bot-work-report:mcp:launch:41a1:run:thread:mcp%3Alaunch%3A41a1:ordinal:9:completed",
      ),
    );
    expect(key).not.toBeNull();
    expect(forkWorkReportThreadId(key!, ["mcp:launch", "mcp:launch:41a1", "other"])).toBe(
      "mcp:launch:41a1",
    );
  });

  it("reads a watched report and ignores other notifications", () => {
    expect(forkWorkReportKey(itemId("message:fork-bot-work-seen:t1:run:x:failed"))).toBe(
      "t1:run:x:failed",
    );
    expect(forkWorkReportKey(itemId("message:scheduled-wake:t1"))).toBeNull();
    expect(forkWorkReportKey("turn-item:provider:x")).toBeNull();
    expect(forkWorkReportThreadId("t1:run:x", ["t2"])).toBeNull();
  });

  it("reads a delegated child's question as the child's report, in its parent only", () => {
    const unnamed = { kind: "delegated_task" as const, taskIds: [NodeId.make("task-1")] };
    const source = { ...unnamed, childThreadId: ThreadId.make("mcp:child") };
    const id = itemId("message:delegated-task-question:mcp:p1:request:9");
    const report = forkDelegatedQuestionOf({ id, threadId: "mcp:p1", source });
    expect(report).toEqual({
      key: "mcp:child:request:9",
      threadId: "mcp:child",
      requestKind: "question",
    });
    expect(forkWorkReportRequestId(report!.key, "mcp:child")).toBe("request:9");
    expect(forkDelegatedQuestionOf({ id, threadId: "mcp:p", source })).toBeNull();
    expect(forkDelegatedQuestionOf({ id, threadId: "mcp:p1", source: unnamed })).toBeNull();
    expect(
      forkDelegatedQuestionOf({
        id: itemId("message:delegated-task-result:mcp:p1:task-1"),
        threadId: "mcp:p1",
        source,
      }),
    ).toBeNull();
  });
});

describe("thread requests from reports", () => {
  it("tells a question or approval report from a finished one", () => {
    expect(forkWorkReportRequestKind("Rate limiting has a question")).toBe("question");
    expect(forkWorkReportRequestKind("Rate limiting needs an approval")).toBe("approval");
    expect(forkWorkReportRequestKind("Rate limiting finished")).toBeNull();
  });

  it("reads the request a report names, so its card answers that one", () => {
    expect(forkWorkReportRequestId("mcp:t1:request-1", "mcp:t1")).toBe("request-1");
    expect(forkWorkReportRequestId("mcp:t1", "mcp:t1")).toBeNull();
    expect(forkWorkReportRequestId("mcp:t2:request-1", "mcp:t1")).toBeNull();
  });
});

describe("pendingRequestFor", () => {
  it("binds a card to its report's request, not the thread's first open one", () => {
    const older = { requestId: RuntimeRequestId.make("request-1") };
    const newer = { requestId: RuntimeRequestId.make("request-2") };
    expect(pendingRequestFor([older, newer], newer.requestId)).toBe(newer);
    expect(pendingRequestFor([older, newer], RuntimeRequestId.make("request-3"))).toBeUndefined();
    // A caller naming none (a Petal digest) keeps the first.
    expect(pendingRequestFor([older, newer], undefined)).toBe(older);
  });
});

describe("childRequestPendingOf", () => {
  const asked = RuntimeRequestId.make("request-1");
  it("trusts a detail that lists the request, and the thread list over one older than it", () => {
    // A detail cached before the question was asked does not list it: the thread list decides.
    expect(childRequestPendingOf(null, asked, asked)).toBe(true);
    expect(childRequestPendingOf(undefined, asked, asked)).toBe(true);
    // A current detail wins, even before the thread list catches up with an answer.
    expect(childRequestPendingOf("resolved", asked, asked)).toBe(false);
    // A second open request the thread list does not name.
    expect(childRequestPendingOf("pending", asked, RuntimeRequestId.make("request-2"))).toBe(true);
    expect(childRequestPendingOf(null, asked, null)).toBe(false);
    expect(childRequestPendingOf(undefined, asked, null)).toBeNull();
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
              ...(row.forkThreadRows ?? []).map((l) => `in-reply:${l.id}`),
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
