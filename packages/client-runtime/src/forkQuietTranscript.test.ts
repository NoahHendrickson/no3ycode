import { RunId, ThreadId } from "@t3tools/contracts";
import { FORK_BOT_QUIET_REPLY } from "@t3tools/shared/forkBotTags";
import { describe, expect, it } from "vite-plus/test";

import {
  type ForkCompactionRead,
  type ForkQuietWakeRead,
  forkLastThreadReports,
  forkQuietCompactions,
  forkQuietWakeRunIds,
  forkWithoutQuietRuns,
} from "./forkQuietTranscript.ts";

const run = (id: string) => RunId.make(id);
const same = <T>(entry: T) => entry;
const none = { unsettledRunId: null, failedRunIds: new Set<RunId>(), revealedMessageId: null };

const reply = (id: string, text = FORK_BOT_QUIET_REPLY, attemptStatus?: string) =>
  ({
    kind: "reply",
    runId: run(id),
    messageId: `reply-${id}`,
    text,
    ...(attemptStatus === undefined ? {} : { attemptStatus }),
  }) satisfies ForkQuietWakeRead;
const report = (id: string, thread: string, requestKind: "question" | null = null) =>
  ({
    kind: "work-report",
    runId: run(id),
    report: { key: thread, threadId: ThreadId.make(thread), requestKind },
  }) satisfies ForkQuietWakeRead;
const work = (id: string) => ({ kind: "other", runId: run(id) }) satisfies ForkQuietWakeRead;

describe("forkQuietWakeRunIds", () => {
  it("hides a finished run that ends on the quiet reply, unless someone asked or it failed", () => {
    const entries: ForkQuietWakeRead[] = [
      report("quiet", "a"),
      reply("quiet"),
      { kind: "prompt", runId: run("asked"), messageId: "p", owner: true },
      reply("asked"),
      { kind: "asks-owner", runId: run("approval") },
      reply("approval"),
      { kind: "started-launch", runId: run("launch"), threadId: ThreadId.make("b") },
      reply("launch"),
      reply("failed"),
      reply("stopped", FORK_BOT_QUIET_REPLY, "interrupted"),
      reply("live"),
      reply("news", "The build is green"),
    ];
    expect(
      forkQuietWakeRunIds(entries, same, "bot", {
        unsettledRunId: run("live"),
        failedRunIds: new Set([run("failed")]),
        revealedMessageId: null,
      }),
    ).toEqual(new Set([run("quiet")]));
  });

  it("keeps a revealed reply's run", () => {
    expect(
      forkQuietWakeRunIds([reply("quiet")], same, "bot", {
        ...none,
        revealedMessageId: "reply-quiet",
      }).size,
    ).toBe(0);
  });

  it("hides a coordinator's run only when a request report or a child's notice started it", () => {
    const entries: ForkQuietWakeRead[] = [
      report("plain", "a"),
      reply("plain"),
      report("request", "a", "question"),
      reply("request"),
      { kind: "delegated-completion", runId: run("child") },
      reply("child"),
    ];
    expect(forkQuietWakeRunIds(entries, same, "coordinator", none)).toEqual(
      new Set([run("request"), run("child")]),
    );
  });
});

describe("forkWithoutQuietRuns", () => {
  it("drops a sprint's run from the report that woke it, keeping the reports asked to stay", () => {
    const kept = report("wake-2", "a");
    const entries: ForkQuietWakeRead[] = [
      work("wake-1"),
      report("wake-1", "a"),
      work("wake-1"),
      reply("wake-1"),
      kept,
      reply("wake-2"),
    ];
    const runIds = forkQuietWakeRunIds(entries, same, "bot", none);
    expect(
      forkWithoutQuietRuns(entries, same, runIds, "bot", {
        keepRequestReports: true,
        keep: new Set([kept]),
      }),
    ).toEqual([entries[0], kept]);
  });

  it("keeps a coordinator's delegated question, which carries the owner's card", () => {
    const question: ForkQuietWakeRead = { kind: "delegated-question", runId: run("wake") };
    const entries = [question, reply("wake")];
    const runIds = forkQuietWakeRunIds(entries, same, "coordinator", none);
    expect(
      forkWithoutQuietRuns(entries, same, runIds, "coordinator", {
        keepRequestReports: false,
        keep: new Set(),
      }),
    ).toEqual([question]);
  });
});

describe("forkLastThreadReports", () => {
  it("keeps each unlaunched thread's latest finished report", () => {
    const launched = report("wake-1", "launched");
    const older = report("wake-2", "a");
    const latest = report("wake-3", "a");
    const entries: ForkQuietWakeRead[] = [
      { kind: "started-launch", runId: run("run-1"), threadId: ThreadId.make("launched") },
      launched,
      older,
      report("wake-3", "b", "question"),
      latest,
    ];
    expect(forkLastThreadReports(entries, same)).toEqual(new Set([latest]));
  });
});

describe("forkQuietCompactions", () => {
  it("leaves out automatic and idle compactions, keeping explicit, resumed and failed ones", () => {
    const entries: ForkCompactionRead[] = [
      { kind: "compaction", runId: run("auto"), failed: false },
      { kind: "compact-command", runId: run("idle"), idle: true },
      { kind: "compaction", runId: run("idle"), failed: false },
      { kind: "compact-command", runId: run("explicit"), idle: false },
      { kind: "compaction", runId: run("explicit"), failed: false },
      { kind: "resume-answer", runId: run("resume") },
      { kind: "compaction", runId: run("resume"), failed: false },
      { kind: "compaction", runId: run("resume"), failed: false },
      { kind: "compaction", runId: run("failed"), failed: true },
      { kind: "compaction", runId: null, failed: false },
    ];
    const quiet = forkQuietCompactions(entries, same);
    expect([...quiet.entries].map((entry) => entries.indexOf(entry))).toEqual([0, 1, 2, 7]);
    expect(quiet.runIds).toEqual(new Set([run("auto"), run("idle"), run("resume")]));
  });
});
