import { describe, expect, it } from "vite-plus/test";
import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import { forkSpaceTranscript, forkTranscriptGapStyle } from "./forkTranscriptSpacing";
import type { ForkThreadHost } from "./threadLaunchCards/forkThreadHost";

const row = (fields: object) => fields as unknown as MessagesTimelineRow;
const reply = (showAssistantMeta = false) =>
  row({ kind: "message", id: "reply", message: { role: "assistant" }, showAssistantMeta });
const user = row({ kind: "message", id: "user", message: { role: "user" } });
const sent = row({ kind: "sent-message", id: "sent" });
const tool = (continuesWorkLog = false) => row({ kind: "work-live", id: "tool", continuesWorkLog });
const images = row({ kind: "viewed-images", id: "images" });
const live = row({ kind: "working", id: "working" });
const compaction = row({ kind: "context-compaction", id: "compaction" });
const subagent = row({
  kind: "event",
  id: "subagent",
  projectedItem: { item: { type: "subagent" } },
  continuesWorkLog: false,
});

const gaps = (rows: MessagesTimelineRow[]) =>
  forkSpaceTranscript(rows, null).map((row) => forkTranscriptGapStyle(row)?.paddingTop ?? 0);

describe("forkSpaceTranscript gaps", () => {
  it.each([
    ["a tool row under reply text", [reply(), tool()], [0, 12]],
    ["reply text under a tool row", [tool(), reply()], [0, 12]],
    ["a sent message under a tool row", [tool(), sent], [0, 12]],
    ["a subagent's start line under reply text", [reply(), subagent], [0, 12]],
    ["reply text under a subagent's start line", [subagent, reply()], [0, 12]],
    ["a tool row under a reply that already shows its meta", [reply(true), tool()], [0, 4]],
    ["the live line under a tool row", [tool(), live], [0, 10]],
    ["the live line under a tool row that continued", [tool(true), live], [0, 18]],
    ["the live line under reply text", [reply(), live], [0, 10]],
    ["the live line under viewed images", [images, live], [0, 12]],
    ["the live line under a user message", [user, live], [0, 4]],
    ["a reply under a user message", [user, reply()], [0, 0]],
    ["a tool row under a compaction", [compaction, tool()], [0, 8]],
    ["a compaction under a tool row", [tool(), compaction], [0, 8]],
    ["a compaction under reply text", [reply(), compaction], [0, 8]],
    ["a thread's report under the live line", [live, tool()], [0, 0]],
  ])("tops up %s to 24px", (_, rows, expected) => {
    expect(gaps(rows)).toEqual(expected);
  });
});

describe("forkSpaceTranscript request cards", () => {
  const host = {} as ForkThreadHost;
  const report = (request?: "question", continuesWorkLog = true) => {
    const source = {
      kind: "system",
      forkWorkReport: { threadId: "t", ...(request && { request: { id: "r", kind: request } }) },
    };
    const item = { type: "notification", source };
    const entry = {
      id: "turn-item:message:message%3Afork-bot-work-report%3At%3Ar",
      label: "t",
      itemType: "notification",
      projectedItem: { item },
    };
    return row({ kind: "work", id: "report", groupedEntries: [entry], continuesWorkLog });
  };
  const room = (rows: MessagesTimelineRow[], at: ForkThreadHost | null = host) =>
    forkSpaceTranscript(rows, at).map((spaced) => {
      const style = forkTranscriptGapStyle(spaced) as Record<string, string> | undefined;
      return [style?.["--fork-request-card-above"], style?.["--fork-request-card-below"]];
    });
  const none = [undefined, undefined];

  it.each([
    [
      "half each between two cards",
      [report("question"), report("question")],
      [
        ["0px", "12px"],
        ["12px", "0px"],
      ],
    ],
    ["all of it above a plain thread row", [report("question"), report()], [["0px", "24px"], none]],
    ["all of it under a plain thread row", [report(), report("question")], [none, ["24px", "0px"]]],
    ["48px above the next turn's reply", [report("question"), reply()], [["0px", "24px"], none]],
    ["48px above the owner's next message", [report("question"), user], [["0px", "48px"], none]],
    ["nothing to a run of plain thread rows", [report(), report()], [none, none]],
    ["nothing where the row's own gap reaches 24px", [reply(), report("question")], [none, none]],
  ])("gives %s", (_, rows, expected) => {
    expect(room(rows)).toEqual(expected);
  });

  it("gives none in a chat that draws no cards", () => {
    const rows = [report("question"), report()];
    expect(room(rows)).not.toEqual([none, none]);
    expect(room(rows, null)).toEqual([none, none]);
  });
});

describe("forkSpaceTranscript", () => {
  it("copies only the rows that gain a gap, and keeps the copies while it holds", () => {
    const rows = [reply(), tool()];
    const spaced = forkSpaceTranscript(rows, null);
    expect(spaced[0]).toBe(rows[0]);
    expect(spaced[1]).not.toBe(rows[1]);
    expect(forkTranscriptGapStyle(spaced[1]!)).toEqual({ paddingTop: 12 });
    expect(forkSpaceTranscript([...rows], null)[1]).toBe(spaced[1]);
  });

  it("hands over a fresh copy when a row's gap changes, and the bare row when it goes", () => {
    const first = forkSpaceTranscript([tool(), live], null)[1]!;
    const moved = forkSpaceTranscript([tool(true), live], null)[1]!;
    expect(forkTranscriptGapStyle(first)).toEqual({ paddingTop: 10 });
    expect(moved).not.toBe(first);
    expect(forkTranscriptGapStyle(moved)).toEqual({ paddingTop: 18 });
    expect(forkSpaceTranscript([live], null)[0]).toBe(live);
  });

  it("returns the same array when no row needs a gap", () => {
    const rows = [user, reply()];
    expect(forkSpaceTranscript(rows, null)).toBe(rows);
  });
});
