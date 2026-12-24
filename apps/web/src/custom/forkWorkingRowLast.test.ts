import { forkThinkingWord } from "@t3tools/shared/forkThinkingWords";
import { describe, expect, it } from "vite-plus/test";
import {
  deriveMessagesTimelineRows,
  type MessagesTimelineRow,
} from "~/components/chat/MessagesTimeline.logic";
import {
  forkLiveStatusRows,
  forkStatusLineAdvance,
  forkStatusLineDwellEnd,
  forkStatusLineDwellReconcile,
  forkStatusLineDwellStart,
  forkStatusLineReconcile,
  forkStatusLineRotates,
  forkStatusLineStart,
  forkStatusLineText,
  forkStatusLineVoices,
  isForkStatusLine,
  type ForkLiveRow,
} from "./forkWorkingRowLast";

type Entries = Parameters<typeof deriveMessagesTimelineRows>[0]["timelineEntries"];

const at = (second: number) => `2026-01-01T00:00:${String(second).padStart(2, "0")}Z`;
const command = (
  id: string,
  second: number,
  status: "inProgress" | "completed" | "failed" | undefined,
) => ({
  id: `${id}-entry`,
  kind: "work" as const,
  createdAt: at(second),
  entry: {
    id,
    createdAt: at(second),
    runId: "turn-1" as never,
    label: `Running ${id}`,
    command: `rg ${id}`,
    requestKind: "command" as const,
    tone: "tool" as const,
    ...(status === undefined ? {} : { toolLifecycleStatus: status }),
  },
});
const reasoning = (second: number) => {
  const work = command("thought", second, "inProgress");
  const { command: _command, requestKind: _requestKind, ...entry } = work.entry;
  return {
    ...work,
    entry: {
      ...entry,
      detail: entry.label,
      itemType: "reasoning" as const,
      tone: "thinking" as const,
    },
  };
};
const commentary = (second: number) => ({
  id: "commentary-entry",
  kind: "message" as const,
  createdAt: at(second),
  message: {
    id: "commentary" as never,
    role: "assistant" as const,
    text: "Starting another command.",
    runId: "turn-1" as never,
    createdAt: at(second),
    updatedAt: at(second),
    streaming: false,
  },
});

function derive(timelineEntries: Entries, expandedWorkGroupIds?: ReadonlySet<string>) {
  return deriveMessagesTimelineRows({
    timelineEntries,
    latestRun: {
      runId: "turn-1" as never,
      status: "running",
      startedAt: at(0),
      completedAt: null,
    },
    isWorking: true,
    activeTurnStartedAt: at(0),
    turnDiffSummaries: [],
    supportsConversationRollback: false,
    ...(expandedWorkGroupIds ? { expandedWorkGroupIds } : {}),
  });
}

const kinds = (rows: MessagesTimelineRow[]) => rows.map((row) => row.kind);
function statusLine(rows: MessagesTimelineRow[]) {
  const last = rows.at(-1);
  return last?.kind === "working" && isForkStatusLine(last) ? last.forkLive : undefined;
}

describe("forkLiveStatusRows", () => {
  it("folds the thinking line into the bottom status line", () => {
    const rows = derive([]);
    expect(kinds(rows)).toEqual(["working", "thinking"]);
    const result = forkLiveStatusRows(rows);
    expect(kinds(result)).toEqual(["working"]);
    expect(statusLine(result)?.kind).toBe("thinking");
  });

  it("folds the tool stretch at the turn's tail into the line", () => {
    const rows = derive([command("first", 5, "completed"), command("second", 6, "inProgress")]);
    expect(kinds(rows)).toEqual(["working", "work-live"]);
    const result = forkLiveStatusRows(rows);
    expect(kinds(result)).toEqual(["working"]);
    const live = statusLine(result);
    expect(live?.kind === "work-live" && live.active && live.entry.id).toBe("second");
  });

  it("keeps a running tool in place, past commentary, above a Thinking line", () => {
    const rows = derive([command("first", 5, "inProgress"), commentary(6)]);
    expect(kinds(rows)).toEqual(["working", "work-live", "message"]);
    const result = forkLiveStatusRows(rows);
    expect(kinds(result)).toEqual(["work-live", "message", "working"]);
    expect(statusLine(result)).toBeNull();
  });

  it("keeps one line below a steer the provider has not placed yet", () => {
    const steer = commentary(6);
    const rows = derive([
      command("first", 5, "inProgress"),
      {
        ...steer,
        optimistic: true,
        message: { ...steer.message, role: "user", inputIntent: "steer" },
      },
    ]);
    expect(kinds(rows)).toEqual(["working", "work-live", "message"]);
    const result = forkLiveStatusRows(rows);
    expect(kinds(result)).toEqual(["message", "working"]);
    expect(statusLine(result)?.kind).toBe("work-live");
  });

  it("seeds the thinking word from what last landed, so it holds until something new does", () => {
    const seed = (entries: Entries) => {
      const last = forkLiveStatusRows(derive(entries)).at(-1);
      return last?.kind === "working" && isForkStatusLine(last) ? last.forkWordSeed : undefined;
    };
    const running = seed([command("first", 5, "inProgress")]);
    expect(seed([command("first", 5, "inProgress")])).toBe(running);
    expect(seed([command("first", 5, "completed"), command("second", 6, "inProgress")])).not.toBe(
      running,
    );
    expect(seed([reasoning(5)])).toBe("thought");
  });

  it("keeps a tool with no lifecycle status running, as upstream does", () => {
    const rows = derive([command("first", 5, undefined)]);
    expect(rows.find((row) => row.kind === "work-live")?.active).toBe(true);
    const tool = statusLine(forkLiveStatusRows(rows));
    expect(tool?.kind === "work-live" && tool.active).toBe(true);
  });

  it("draws a tool that already finished as settled, not running", () => {
    const rows = derive([command("first", 5, "completed")]);
    const live = rows.find((row) => row.kind === "work-live");
    expect(live?.active).toBe(true);
    const result = forkLiveStatusRows(rows);
    expect(kinds(result)).toEqual(["working"]);
    const tool = statusLine(result);
    expect(tool?.kind === "work-live" && tool.active).toBe(false);
  });

  it("keeps an open group's details above the line, which holds its toggle", () => {
    const groupId = derive([command("first", 5, "inProgress")]).find(
      (row) => row.kind === "work-live",
    )?.groupId;
    const rows = derive([command("first", 5, "inProgress")], new Set([groupId!]));
    const result = forkLiveStatusRows(rows);
    expect(kinds(result)).toEqual(["work", "working"]);
    const live = statusLine(result);
    expect(live?.kind === "work-live" && live.expanded).toBe(true);
  });

  it("leaves reasoning a reply followed in the trail and folds the thinking row", () => {
    const result = forkLiveStatusRows(derive([reasoning(5), commentary(6)]));
    expect(kinds(result)).toEqual(["work-toggle", "message", "working"]);
    expect(statusLine(result)?.kind).toBe("thinking");
  });

  it("folds live reasoning into the line instead of doubling it", () => {
    const rows = derive([reasoning(5)]);
    expect(rows.some((row) => row.kind === "work-live" && row.entry.itemType === "reasoning")).toBe(
      true,
    );
    const result = forkLiveStatusRows(rows);
    expect(kinds(result)).toEqual(["working"]);
    expect(statusLine(result)?.kind).toBe("work-live");
  });

  it("folds a failed tool's grouped thinking row into the line, which opens the group", () => {
    const rows = derive([reasoning(4), command("first", 5, "failed")]);
    expect(rows.some((row) => row.kind === "thinking" && row.groupId !== undefined)).toBe(true);
    const result = forkLiveStatusRows(rows);
    expect(kinds(result)).toEqual(["working"]);
    const live = statusLine(result);
    expect(live?.kind === "thinking" && live.groupId).toBeTruthy();
  });

  it("folds a failed group into the one line while an earlier tool still runs", () => {
    const rows = derive([
      command("first", 5, "inProgress"),
      commentary(6),
      command("second", 7, "failed"),
    ]);
    expect(rows.some((row) => row.kind === "work-live" && row.active)).toBe(true);
    expect(rows.some((row) => row.kind === "thinking" && row.groupId !== undefined)).toBe(true);
    const result = forkLiveStatusRows(rows);
    expect(result.some((row) => row.kind === "thinking")).toBe(false);
    expect(statusLine(result)?.kind).toBe("thinking");
  });

  it("keeps row identity while the stable rows are unchanged", () => {
    const rows = derive([]);
    expect(forkLiveStatusRows(rows)).toBe(forkLiveStatusRows(rows));
    // A new array around the same rows reuses the merged row, so its frame skips a render.
    expect(forkLiveStatusRows([...rows]).at(-1)).toBe(forkLiveStatusRows(rows).at(-1));
    const idle = derive([]).filter((row) => row.kind !== "working");
    expect(forkLiveStatusRows(idle)).toBe(idle);
  });
});

describe("forkLiveStatusRows while the line yields the tail", () => {
  it.each([
    ["a running tool", [command("first", 5, "inProgress")], ["work-live", "working"]],
    ["the thinking row", [], ["thinking", "working"]],
  ])("leaves %s in place above Working for …", (_, entries, expected) => {
    const result = forkLiveStatusRows(derive(entries), true);
    expect(kinds(result)).toEqual(expected);
    const last = result.at(-1);
    expect(last?.kind === "working" && isForkStatusLine(last)).toBe(false);
  });

  it("keeps an open group's toggle above its details", () => {
    const groupId = derive([command("first", 5, "inProgress")]).find(
      (row) => row.kind === "work-live",
    )?.groupId;
    const rows = derive([command("first", 5, "inProgress")], new Set([groupId!]));
    expect(kinds(forkLiveStatusRows(rows, true))).toEqual(["work-live", "work", "working"]);
  });
});

describe("forkStatusLineVoices", () => {
  const activity = { providerStartingLabel: null, liveAnswerPreview: null };
  const thinking = { kind: "thinking", id: "live", createdAt: null } as ForkLiveRow;
  const reasoning = {
    kind: "work-live",
    active: true,
    entry: { itemType: "reasoning" },
  } as unknown as ForkLiveRow;
  const tool = (status: "inProgress" | "completed") =>
    statusLine(forkLiveStatusRows(derive([command("first", 5, status)]))) ?? null;

  it.each([
    ["the thinking line", thinking, activity, { pinned: null, tool: null, thought: null }],
    [
      "a provider startup",
      thinking,
      { ...activity, providerStartingLabel: "Starting session" },
      { pinned: "Starting session", tool: null, thought: null },
    ],
    [
      "subagents it waits on",
      { ...thinking, label: "waiting" },
      activity,
      { pinned: "waiting", tool: null, thought: null },
    ],
    [
      "a thought",
      reasoning,
      { ...activity, liveAnswerPreview: "Tiger cubs" },
      { pinned: null, tool: null, thought: "Tiger cubs" },
    ],
    [
      "a running tool",
      tool("inProgress"),
      activity,
      {
        pinned: null,
        tool: { key: "first", label: expect.stringMatching(/ rg$/u) },
        thought: null,
      },
    ],
    ["a settled tool", tool("completed"), activity, { pinned: null, tool: null, thought: null }],
    [
      "the line under a tool that stays in place",
      null,
      activity,
      { pinned: null, tool: null, thought: null },
    ],
  ])("reads %s", (_, live, state, voices) => {
    expect(forkStatusLineVoices(live, state, undefined)).toEqual(voices);
  });

  it.each([
    ["cubs.", "cubs"],
    ["cubs...", "cubs..."],
    ["cubs?", "cubs?"],
    [".", null],
  ])("reads the thought %s as %s", (preview, thought) => {
    expect(
      forkStatusLineVoices(reasoning, { ...activity, liveAnswerPreview: preview }, undefined)
        .thought,
    ).toBe(thought);
  });
});

describe("the status line rotation", () => {
  const voices = (tool: string | null, thought: string | null) => ({
    pinned: null,
    tool: tool === null ? null : { key: tool, label: `run ${tool}` },
    thought,
  });
  const advance = forkStatusLineAdvance;

  it("moves through thought, tool and word one beat at a time, skipping the silent", () => {
    const line = forkStatusLineStart(voices("vp", "checking"));
    expect(line.voice).toBe("tool");
    expect(advance(line).voice).toBe("word");
    expect(advance(advance(line)).voice).toBe("thought");
    expect(advance(forkStatusLineStart(voices(null, "checking"))).voice).toBe("word");
    expect(forkStatusLineRotates(voices(null, null))).toBe(false);
    expect(forkStatusLineRotates({ ...voices("vp", "checking"), pinned: "waiting" })).toBe(false);
  });

  it("keeps the word and its beat when a tool it is not showing settles", () => {
    const word = advance(forkStatusLineStart(voices("vp", "old")));
    const settled = forkStatusLineReconcile(word, voices(null, "old"));
    expect(settled.voice).toBe("word");
    expect(settled.arrival).toBe(word.arrival);
  });

  it("moves on once when the tool showing settles on a beat", () => {
    // The beat lands on the stored line first; the render then finds the word still speaking.
    const beat = advance(forkStatusLineStart(voices("vp", "old")));
    expect(forkStatusLineReconcile(beat, voices(null, "old")).voice).toBe("word");
  });

  it("hands a tool that settles between beats back to the thought, with a full beat", () => {
    const line = forkStatusLineStart(voices("vp", "old"));
    const settled = forkStatusLineReconcile(line, voices(null, "old"));
    expect(settled.voice).toBe("thought");
    expect(settled.arrival).toBe(line.arrival + 1);
    expect(
      forkStatusLineReconcile(forkStatusLineStart(voices("vp", null)), voices(null, null)).voice,
    ).toBe("word");
  });

  it("treats a thought that is still streaming as the same arrival", () => {
    const word = advance(forkStatusLineStart(voices("vp", "Check")));
    const grown = forkStatusLineReconcile(word, voices("vp", "Checking the tests"));
    expect(grown.voice).toBe("word");
    expect(grown.arrival).toBe(word.arrival);
    expect(grown.thought).toBe("Checking the tests");
  });

  it("hands the line to a new tool or a new thought at once", () => {
    const line = forkStatusLineStart(voices("a", "old"));
    expect(forkStatusLineReconcile(line, voices("b", "old")).voice).toBe("tool");
    const thought = forkStatusLineReconcile(line, voices("a", "new"));
    expect(thought.voice).toBe("thought");
    expect(thought.arrival).toBe(line.arrival + 1);
    expect(forkStatusLineReconcile(line, voices("a", "old"))).toBe(line);
  });

  it("holds each label for its dwell, letting only a growing thought through", () => {
    const thought = forkStatusLineDwellStart("checking", true);
    const waiting = forkStatusLineDwellReconcile(thought, "run vp", false);
    expect(waiting).toBe(thought);
    const grown = forkStatusLineDwellReconcile(thought, "checking the tests", true);
    expect([grown.label, grown.arrival]).toEqual(["checking the tests", thought.arrival]);
    const tool = forkStatusLineDwellStart("run vp", false);
    expect(forkStatusLineDwellReconcile(tool, "run vp then more", true)).toBe(tool);
    const ended = forkStatusLineDwellEnd(grown, grown.arrival);
    const taken = forkStatusLineDwellReconcile(ended, "run vp", false);
    expect([taken.label, taken.dwelling, taken.arrival]).toEqual([
      "run vp",
      true,
      grown.arrival + 1,
    ]);
    expect(forkStatusLineDwellEnd(taken, grown.arrival)).toBe(taken);
  });

  it("says the pinned label, else the voice showing, with a fresh word each lap", () => {
    const all = voices("vp", "checking");
    const line = forkStatusLineStart(all);
    expect(forkStatusLineText({ ...all, pinned: "waiting" }, line, "seed")).toBe("waiting");
    expect(forkStatusLineText(all, line, "seed")).toBe("run vp");
    const word = advance(line);
    expect(forkStatusLineText(all, advance(word), "seed")).toBe("checking");
    const laps = [word, advance(advance(advance(word)))].map((at) => at.lap);
    expect(laps[1]).toBe(laps[0]! + 1);
    expect(
      forkStatusLineText(voices(null, null), forkStatusLineStart(voices(null, null)), "seed"),
    ).toBe(forkThinkingWord("seed"));
  });
});

describe("a running turn holds its replies (fork-quiet-live-turn)", () => {
  const run = (isWorking: boolean) => ({
    runId: "turn-1" as never,
    status: isWorking ? ("running" as const) : ("completed" as const),
    startedAt: at(0),
    completedAt: isWorking ? null : at(9),
    ...(isWorking ? {} : { turnEnded: true }),
  });
  const rowsFor = (
    entries: Entries,
    isWorking: boolean,
    options: {
      readonly waitingOnUser?: boolean;
      readonly expandedWorkGroupIds?: ReadonlySet<string>;
      readonly hold?: "all" | "chunks";
    } = {},
  ) =>
    forkLiveStatusRows(
      deriveMessagesTimelineRows({
        timelineEntries: entries,
        latestRun: run(isWorking),
        isWorking,
        activeTurnStartedAt: at(0),
        turnDiffSummaries: [],
        supportsConversationRollback: false,
        forkLiveReplyHold: options.hold ?? "all",
        forkShowLatestHeldReply: options.waitingOnUser === true,
        ...(options.expandedWorkGroupIds
          ? { expandedWorkGroupIds: options.expandedWorkGroupIds }
          : {}),
      }),
    );
  const turn = [
    reasoning(2),
    command("first", 3, "completed"),
    commentary(4),
    command("second", 5, "inProgress"),
  ];

  it("closes the steps before the newest reply into one row and folds the rest into the line", () => {
    expect(kinds(rowsFor(turn, true))).toEqual(["work-toggle", "working"]);
    expect(kinds(rowsFor(turn.slice(0, 3), true))).toEqual(["work-toggle", "working"]);
    expect(kinds(rowsFor(turn.slice(0, 2), true))).toEqual(["working"]);
    // A later reply grows the one row; a row per stretch was tried and rejected as noisy.
    const later = {
      ...commentary(6),
      id: "later-entry",
      message: { ...commentary(6).message, id: "later" as never },
    };
    const grown = rowsFor(
      [
        ...turn.slice(0, 3),
        command("second", 5, "completed"),
        later,
        command("third", 7, "inProgress"),
      ],
      true,
    );
    expect(kinds(grown)).toEqual(["work-toggle", "working"]);
    const summary = grown[0];
    expect(summary?.kind === "work-toggle" && summary.hiddenCount).toBe(3);
  });

  it("keeps an opened status line open when the next reply lands or its tool fails", () => {
    const reply = (n: number, second: number) => {
      const entry = commentary(second);
      return {
        ...entry,
        id: `reply-${n}-entry`,
        message: { ...entry.message, id: `reply-${n}` as never },
      };
    };
    const first = [command("a", 2, "completed"), reply(1, 3), command("b", 4, "inProgress")];
    const opened = statusLine(rowsFor(first, true))?.groupId;
    expect(opened).toBeDefined();
    const next = [
      ...first.slice(0, 2),
      command("b", 4, "completed"),
      reply(2, 5),
      command("c", 6, "inProgress"),
    ];
    expect(
      statusLine(rowsFor(next, true, { expandedWorkGroupIds: new Set([opened!]) }))?.expanded,
    ).toBe(true);
    const failed = [...first.slice(0, 2), command("b", 4, "failed")];
    expect(
      statusLine(rowsFor(failed, true, { expandedWorkGroupIds: new Set([opened!]) }))?.expanded,
    ).toBe(true);
  });

  it("settles a thought whose only follower is a held reply", () => {
    const live = (rows: MessagesTimelineRow[]) => {
      const line = statusLine(rows);
      return line?.kind === "work-live" && line.active && line.entry.itemType === "reasoning";
    };
    expect(live(rowsFor([reasoning(2)], true))).toBe(true);
    expect(live(rowsFor([reasoning(2), commentary(3)], true))).toBe(false);
  });

  it("shows only the reply that led to the request while the turn waits on the user", () => {
    const earlier = { ...commentary(2), id: "earlier-entry" };
    const shown = (rows: MessagesTimelineRow[]) =>
      rows.flatMap((row) => (row.kind === "message" ? [row.id] : []));
    expect(shown(rowsFor([earlier, commentary(4)], true, { waitingOnUser: true }))).toEqual([
      "commentary-entry",
    ]);
    expect(shown(rowsFor([earlier, commentary(4)], true))).toEqual([]);
  });

  it("with NoeyLessZen, shows a reply that closes a chunk of ten steps once a step follows it", () => {
    const reply = (n: number, second: number) => ({
      ...commentary(second),
      id: `reply-${n}-entry`,
      message: { ...commentary(second).message, id: `reply-${n}` as never },
    });
    const steps = (from: number, count: number) =>
      Array.from({ length: count }, (_, i) => command(`step-${from + i}`, from + i, "completed"));
    const live = command("live", 30, "inProgress");
    const shown = (entries: Entries, hold: "all" | "chunks" = "chunks") =>
      rowsFor(entries, true, { hold }).flatMap((row) =>
        row.kind === "message" ? [row.id] : [row.kind],
      );
    const chunked = [...steps(1, 10), reply(1, 11), ...steps(12, 3), reply(2, 15), live];
    expect(shown(chunked)).toEqual(["work-toggle", "reply-1-entry", "work-toggle", "working"]);
    // Off by default: one climbing row.
    expect(shown(chunked, "all")).toEqual(["work-toggle", "working"]);
    // A step after it is enough; no later reply is needed.
    expect(shown([...steps(1, 10), reply(1, 11), ...steps(12, 3), live])).toEqual([
      "work-toggle",
      "reply-1-entry",
      "working",
    ]);
    // Nothing after it yet: it stays in the status line. Nine steps make no chunk.
    const newest = [...steps(1, 10), reply(1, 11)];
    expect(shown(newest)).toEqual(shown(newest, "all"));
    const short = [...steps(1, 9), reply(1, 11), live];
    expect(shown(short)).toEqual(shown(short, "all"));
  });

  it("shows the replies once the turn ends", () => {
    expect(kinds(rowsFor(turn, false))).toContain("message");
  });
});
