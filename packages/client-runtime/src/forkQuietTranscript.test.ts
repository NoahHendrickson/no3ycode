import { MessageId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { FORK_BOT_QUIET_REPLY } from "@t3tools/shared/forkBotTags";
import { describe, expect, it } from "vite-plus/test";

import {
  type ForkCompactionRead,
  type ForkQuietWakeRead,
  forkQuietCompactions,
  forkQuietReadOfMessage,
  forkQuietWakes,
} from "./forkQuietTranscript.ts";

const run = (id: string) => RunId.make(id);
const same = <T>(entry: T) => entry;
const options = { revealedMessageId: null, keepRequestReports: true };

const reply = (id: string, text = FORK_BOT_QUIET_REPLY, finished = true) =>
  ({
    kind: "reply",
    runId: run(id),
    messageId: `reply-${id}`,
    text,
    finished,
  }) satisfies ForkQuietWakeRead;
const report = (id: string, thread: string, requestKind: "question" | null = null) =>
  ({
    kind: "work-report",
    runId: run(id),
    report: { key: thread, threadId: ThreadId.make(thread), requestKind },
  }) satisfies ForkQuietWakeRead;
const work = (id: string) => ({ kind: "other", runId: run(id) }) satisfies ForkQuietWakeRead;
const shown = (entries: ForkQuietWakeRead[], mode: "bot" | "coordinator" = "bot") => {
  const { hidden } = forkQuietWakes(entries, same, mode, options);
  return entries.filter((entry) => !hidden.has(entry));
};

describe("forkQuietReadOfMessage", () => {
  it("counts only a user message the owner wrote as the owner's", () => {
    const message = { id: MessageId.make("m"), text: "Hi", runId: run("a") };
    expect(forkQuietReadOfMessage({ ...message, role: "user" }, true)).toMatchObject({
      owner: true,
    });
    expect(forkQuietReadOfMessage({ ...message, role: "system" }, true)).toMatchObject({
      owner: false,
    });
    expect(
      forkQuietReadOfMessage({ ...message, role: "user", createdBy: "agent" }, true),
    ).toMatchObject({ owner: false });
  });
});

describe("forkQuietWakes", () => {
  it("hides a finished run that ends on the quiet reply, unless someone asked or it is unfinished", () => {
    const entries: ForkQuietWakeRead[] = [
      report("quiet", "a"),
      reply("quiet"),
      { kind: "prompt", runId: run("asked"), messageId: "p", owner: true },
      reply("asked"),
      { kind: "asks-owner", runId: run("approval") },
      reply("approval"),
      { kind: "started-launch", runId: run("launch"), threadId: ThreadId.make("b") },
      reply("launch"),
      reply("unfinished", FORK_BOT_QUIET_REPLY, false),
      reply("news", "The build is green"),
    ];
    expect(forkQuietWakes(entries, same, "bot", options).quietRunIds).toEqual(
      new Set([run("quiet")]),
    );
  });

  it("keeps a revealed reply's run", () => {
    const entries = [reply("quiet")];
    expect(
      forkQuietWakes(entries, same, "bot", { ...options, revealedMessageId: "reply-quiet" })
        .quietRunIds.size,
    ).toBe(0);
  });

  it("hides a coordinator's run only when a request report or a child's notice started it", () => {
    const entries: ForkQuietWakeRead[] = [
      report("plain", "a"),
      reply("plain"),
      report("request", "b", "question"),
      reply("request"),
      { kind: "delegated-completion", runId: run("child") },
      reply("child"),
    ];
    expect(forkQuietWakes(entries, same, "coordinator", options).quietRunIds).toEqual(
      new Set([run("request"), run("child")]),
    );
  });

  it("drops a sprint's run from the report that woke it, keeping each thread's last report", () => {
    const older = report("wake-1", "a");
    const latest = report("wake-2", "a");
    const before = work("wake-1");
    const entries = [before, older, work("wake-1"), reply("wake-1"), latest, reply("wake-2")];
    expect(shown(entries)).toEqual([before, latest]);
  });

  it("keeps no report of a thread launched here, which its launch row shows", () => {
    const launch: ForkQuietWakeRead = {
      kind: "started-launch",
      runId: run("run-1"),
      threadId: ThreadId.make("a"),
    };
    const launchReply = reply("run-1", "Started it");
    expect(shown([launch, launchReply, report("wake-1", "a"), reply("wake-1")])).toEqual([
      launch,
      launchReply,
    ]);
  });

  it("keeps a coordinator's delegated question, which carries the owner's card", () => {
    const question: ForkQuietWakeRead = { kind: "delegated-question", runId: run("wake") };
    expect(shown([question, reply("wake")], "coordinator")).toEqual([question]);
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
      null,
    ];
    const quiet = forkQuietCompactions(entries, same);
    expect([...quiet.entries].map((entry) => entries.indexOf(entry))).toEqual([0, 1, 2, 7]);
    expect(quiet.runIds).toEqual(new Set([run("auto"), run("idle"), run("resume")]));
  });
});
