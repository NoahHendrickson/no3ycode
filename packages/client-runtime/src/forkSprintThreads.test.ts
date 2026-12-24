import { describe, expect, it } from "vite-plus/test";

import type { ModelSelection } from "@t3tools/contracts/modelSelection";

import {
  parseSprintGoal,
  sprintAnswerLine,
  sprintAnswersFor,
  sprintOwnerEditMarker,
  withSprintAnswer,
  parseSprintThreadModels,
  sprintGoalLine,
  sprintThreadModelLine,
  withSprintGoal,
  withSprintThreadModel,
} from "./forkSprintThreads.ts";

describe("parseSprintGoal", () => {
  it.each([
    ["# Plan\n\nGoal: Ship the composer\n", "Ship the composer"],
    ["# Plan\n\n**Goal:** Ship the composer\n", "Ship the composer"],
    ["# Plan\n\n- Goal: Ship the composer\n", "Ship the composer"],
    ["# Plan\n\nGoal: Not set.\n", null],
    ["# Plan\n\nGoal:\n", null],
    ["# Plan\n\n## Phases\n", null],
    ["Goal: First\nGoal: Second\n", "First"],
    ["# Plan\r\n\r\nGoal: Ship the composer\r\n", "Ship the composer"],
    ["# Plan\n\n**Goal**: Ship the composer\n", "Ship the composer"],
  ])("reads %j as %j", (plan, goal) => {
    expect(parseSprintGoal(plan)).toBe(goal);
  });

  it("round-trips the line it writes, on one line", () => {
    expect(parseSprintGoal(sprintGoalLine("  Ship\n the composer "))).toBe("Ship the composer");
    expect(parseSprintGoal(sprintGoalLine(""))).toBeNull();
  });
});

describe("withSprintGoal", () => {
  it.each([
    [
      "rewrites the goal line and keeps the rest",
      "# Plan\n\n**Goal:** Old\n\nPace: keep going\n",
      "# Plan\n\nGoal: New goal\n\nPace: keep going\n",
    ],
    [
      "puts one back under the title when the sprint dropped it",
      "# Plan\n\nPace: check with me\n",
      "# Plan\n\nGoal: New goal\n\nPace: check with me\n",
    ],
    ["starts a file with no title", "Pace: keep going\n", "Goal: New goal\n\nPace: keep going\n"],
  ])("%s", (_name, plan, expected) => {
    expect(withSprintGoal(plan, "New  goal")).toBe(expected);
  });

  it("rewrites a CRLF or **Goal**: line in place, keeping the file's line endings", () => {
    expect(withSprintGoal("# Plan\r\n\r\nGoal: Old\r\n\r\nPace: go\r\n", "New")).toBe(
      "# Plan\r\n\r\nGoal: New\r\n\r\nPace: go\r\n",
    );
    expect(withSprintGoal("# Plan\n\n**Goal**: Old\n", "New")).toBe("# Plan\n\nGoal: New\n");
    expect(withSprintGoal("# Plan\r\n\r\nPace: go\r\n", "New")).toBe(
      "# Plan\r\n\r\nGoal: New\r\n\r\nPace: go\r\n",
    );
  });

  it("clears to Not set.", () => {
    expect(parseSprintGoal(withSprintGoal("# Plan\n\nGoal: Old\n", ""))).toBeNull();
  });
});

describe("sprint thread model", () => {
  const sonnet = {
    instanceId: "claudeAgent",
    model: "claude-sonnet-5-5",
    options: [{ id: "effort", value: "low" }],
  } as unknown as ModelSelection;
  const opus = { instanceId: "claudeAgent", model: "claude-opus-5-5" } as unknown as ModelSelection;

  it.each([
    ["the line it writes", `# Plan\n\n${sprintThreadModelLine(sonnet)}\n`, sonnet],
    ["bold, without backticks", `**Thread model:** ${JSON.stringify(opus)}\n`, opus],
    ["the not-set note", `${sprintThreadModelLine(null)}\n`, null],
    ["JSON that is not a selection", 'Thread model: `{"model":3}`\n', null],
    ["broken JSON", "Thread model: `{nope}`\n", null],
    ["no line", "# Plan\n\nPace: keep going\n", null],
    ["a CRLF line", `Thread model: \`${JSON.stringify(opus)}\`\r\n`, opus],
    ["**Thread model**:", `**Thread model**: \`${JSON.stringify(opus)}\`\n`, opus],
  ])("reads %s", (_name, plan, expected) => {
    expect(parseSprintThreadModels(plan)).toEqual(expected ? [expected] : []);
  });

  it.each([
    [
      "rewrites the line and keeps the rest",
      "# Plan\n\nGoal: Ship\n\nPace: keep going\nThread model: not set.\n\n## Phases\n",
      `# Plan\n\nGoal: Ship\n\nPace: keep going\n${sprintThreadModelLine(opus)}\n\n## Phases\n`,
    ],
    [
      "puts one back after Pace",
      "# Plan\n\nGoal: Ship\n\nPace: keep going\n\n## Phases\n",
      `# Plan\n\nGoal: Ship\n\nPace: keep going\n${sprintThreadModelLine(opus)}\n\n## Phases\n`,
    ],
    [
      "or after the goal",
      "# Plan\n\nGoal: Ship\n",
      `# Plan\n\nGoal: Ship\n\n${sprintThreadModelLine(opus)}\n`,
    ],
    [
      "rewrites a CRLF line in place",
      "Goal: Ship\r\n\r\nPace: go\r\nThread model: not set.\r\n",
      `Goal: Ship\r\n\r\nPace: go\r\n${sprintThreadModelLine(opus)}\r\n`,
    ],
    [
      "rewrites a **Thread model**: line in place",
      "Pace: go\n**Thread model**: not set.\n",
      `Pace: go\n${sprintThreadModelLine(opus)}\n`,
    ],
    [
      "puts one back after a **Pace**: line",
      "**Goal**: Ship\n\n**Pace**: go\n\n## Phases\n",
      `**Goal**: Ship\n\n**Pace**: go\n${sprintThreadModelLine(opus)}\n\n## Phases\n`,
    ],
    [
      "puts one back after Pace in a CRLF file",
      "Goal: Ship\r\n\r\nPace: go\r\n",
      `Goal: Ship\r\n\r\nPace: go\r\n${sprintThreadModelLine(opus)}\r\n`,
    ],
  ])("%s", (_name, plan, expected) => {
    expect(withSprintThreadModel(plan, opus)).toBe(expected);
    expect(parseSprintThreadModels(withSprintThreadModel(plan, opus))).toEqual([opus]);
  });
});

describe("sprint answers", () => {
  it("keeps the newest answers on top of the sprint's log", () => {
    const first = withSprintAnswer("", "a");
    expect(first).toContain("# Answers");
    expect(first.trimEnd().endsWith("- a")).toBe(true);
    const log = ["b", "c", "d"].reduce((text, line) => withSprintAnswer(text, line, 2), first);
    expect(log.match(/^- /gm)).toHaveLength(2);
    expect(log.trimEnd().endsWith("- d\n- c")).toBe(true);
    // A log written oldest first, before the header said otherwise, is turned on its next write.
    const older = "# Answers\n\nYour owner answered these threads directly.\n\n- a\n- b\n";
    expect(withSprintAnswer(older, "c").trimEnd().endsWith("- c\n- b\n- a")).toBe(true);
  });

  it("names a nested file's owner-edit marker as the turn hook reads it", () => {
    expect(sprintOwnerEditMarker("context/notes/spec.md")).toBe(
      ".claude/owner-edits/context__notes__spec.md",
    );
  });

  it("reads back the latest answers it wrote for each request", () => {
    const log = [
      ["r1", sprintAnswerLine([{ question: "Which color?", answer: "Blue" }])],
      [
        "r1",
        sprintAnswerLine([
          { question: "Which color?", answer: "Red (Recommended)" },
          { question: "Which size?", answer: "Large" },
        ]),
      ],
      [
        "r2",
        sprintAnswerLine([{ question: "Run\n  rm -rf dist; vp build", answer: "Allowed; once" }]),
      ],
    ].reduce(
      (text, [request, line]) =>
        withSprintAnswer(text, `2026-11-27 10:00: Pick (mcp:t1:${request}): ${line}`),
      "",
    );
    expect(sprintAnswersFor(log, "mcp:t1:r1")).toEqual([
      { question: "Which color?", answer: "Red (Recommended)" },
      { question: "Which size?", answer: "Large" },
    ]);
    expect(sprintAnswersFor(log, "mcp:t1:r2")).toEqual([
      { question: "Run rm -rf dist; vp build", answer: "Allowed; once" },
    ]);
    expect(sprintAnswersFor(log, "mcp:t1:r3")).toBeNull();
    expect(
      sprintAnswersFor(
        "- 10:00: Pick (t2:r1): Which color? → blue\n- 10:01: Pick (t2:r1): Which color? → red",
        "t2:r1",
      ),
    ).toEqual([{ question: "Which color?", answer: "red" }]);
  });

  it("reads back a question that holds an arrow", () => {
    const line = sprintAnswerLine([
      { question: "Rename A → B?", answer: "yes" },
      { question: "Then C → D?", answer: "no; later" },
    ]);
    expect(sprintAnswersFor(withSprintAnswer("", `10:00: Pick (t1:r1): ${line}`), "t1:r1")).toEqual(
      [
        { question: "Rename A → B?", answer: "yes" },
        { question: "Then C → D?", answer: "no; later" },
      ],
    );
    // A line written by hand, with bare words, still reads.
    expect(sprintAnswersFor("- 10:00: Pick (t1:r1): Which? → blue; Size? → L", "t1:r1")).toEqual([
      { question: "Which?", answer: "blue" },
      { question: "Size?", answer: "L" },
    ]);
  });
});
