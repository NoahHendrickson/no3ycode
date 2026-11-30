/**
 * What a sprint's or coordinator's transcript leaves out, on the Mac and the iPhone alike — see
 * `.fork/customizations.yaml#fork-quiet-transcript`. Each client reads its own entries into the
 * shapes below.
 */
import type { RunId, ThreadId } from "@t3tools/contracts";
import { isForkBotQuietReply } from "@t3tools/shared/forkBotTags";

import { type ForkWorkReport, forkWorkReportThreadId } from "./forkWorkReports.ts";

/** Whose quiet wakes a transcript hides: a bot's (a sprint) or a coordinator's. */
export type ForkQuietWakeMode = "bot" | "coordinator";

/** One transcript entry, as the quiet wake rules read it. */
export type ForkQuietWakeRead =
  | {
      /** An assistant reply. Without `attemptStatus` (history paged in without attempts) only
          the unsettled run counts as unfinished. */
      readonly kind: "reply";
      readonly runId: RunId | null;
      readonly messageId: string;
      readonly text: string;
      readonly attemptStatus?: string;
    }
  | {
      /** A user message; `owner` when the owner wrote it, not an agent or a scheduled task. */
      readonly kind: "prompt";
      readonly runId: RunId | null;
      readonly messageId: string;
      readonly owner: boolean;
    }
  | { readonly kind: "asks-owner"; readonly runId: RunId | null }
  | {
      readonly kind: "started-launch";
      readonly runId: RunId | null;
      readonly threadId: ThreadId | null;
    }
  | {
      /** A thread's work report notice (a question or approval one carries `requestKind`). */
      readonly kind: "work-report";
      readonly runId: RunId | null;
      readonly report: ForkWorkReport;
    }
  | { readonly kind: "delegated-question"; readonly runId: RunId | null }
  | { readonly kind: "delegated-completion"; readonly runId: RunId | null }
  | { readonly kind: "other"; readonly runId: RunId | null };

interface QuietWakePolicy {
  /** Only a run a thread's request report or a delegated child's notice started can hide. */
  readonly reportedRunsOnly: boolean;
  /** A delegated child's notice, which is no message entry, starts its run, so the reads before
      the quiet reply ("Worked for") go too. */
  readonly noticeStartsRun: boolean;
  /** A delegated child's question notice survives its hidden run: it draws the owner's card. */
  readonly keepsDelegatedQuestions: boolean;
  /** A thread's work report, which is no message entry, starts the run it wakes, so the reads
      before the quiet reply go too. */
  readonly reportStartsRun: boolean;
}

const QUIET_WAKE_POLICIES: Readonly<Record<ForkQuietWakeMode, QuietWakePolicy>> = {
  // Any quiet run, from its first message or the work report that woke it.
  bot: {
    reportedRunsOnly: false,
    noticeStartsRun: false,
    keepsDelegatedQuestions: false,
    reportStartsRun: true,
  },
  // Only a child's question or completion wake (or a request report) ends on the quiet reply.
  coordinator: {
    reportedRunsOnly: true,
    noticeStartsRun: true,
    keepsDelegatedQuestions: true,
    reportStartsRun: false,
  },
};

const isRequestReport = (read: ForkQuietWakeRead) =>
  read.kind === "work-report" && read.report.requestKind !== null;

/** Runs the owner never touched whose attempt completed on the quiet reply. A running or failed
    run, one with an owner message, question or approval, a started thread, and a cited reply's
    run always show. A coordinator's only: a run a thread's request report or a delegated
    child's question or completion notice started, whose card or notice is the exchange. */
export function forkQuietWakeRunIds<Entry>(
  entries: ReadonlyArray<Entry>,
  read: (entry: Entry) => ForkQuietWakeRead,
  mode: ForkQuietWakeMode,
  input: {
    readonly unsettledRunId: RunId | null;
    readonly failedRunIds: ReadonlySet<RunId>;
    readonly revealedMessageId: string | null | undefined;
  },
): ReadonlySet<RunId> {
  const { reportedRunsOnly } = QUIET_WAKE_POLICIES[mode];
  const finalReply = new Map<RunId, Extract<ForkQuietWakeRead, { kind: "reply" }>>();
  const shown = new Set<RunId>();
  const reported = new Set<RunId>();
  for (const entry of entries) {
    const fact = read(entry);
    const { runId } = fact;
    if (runId === null) continue;
    switch (fact.kind) {
      case "asks-owner":
      // A started thread is news, whatever the reply says: hiding the run would hide its row.
      case "started-launch":
        shown.add(runId);
        break;
      case "work-report":
      case "delegated-question":
      case "delegated-completion":
        if (reportedRunsOnly && (fact.kind !== "work-report" || isRequestReport(fact))) {
          reported.add(runId);
        }
        break;
      case "prompt":
        if (fact.messageId === input.revealedMessageId || fact.owner) shown.add(runId);
        break;
      case "reply":
        if (fact.messageId === input.revealedMessageId) shown.add(runId);
        finalReply.set(runId, fact);
        break;
      case "other":
        break;
    }
  }
  const quiet = new Set<RunId>();
  for (const [runId, reply] of finalReply) {
    if (shown.has(runId) || input.failedRunIds.has(runId)) continue;
    if (reportedRunsOnly && !reported.has(runId)) continue;
    const finished =
      reply.attemptStatus !== undefined
        ? reply.attemptStatus === "completed"
        : runId !== input.unsettledRunId;
    if (finished && isForkBotQuietReply(reply.text)) quiet.add(runId);
  }
  return quiet;
}

/** The finished report that stays when a quiet wake hides it: each thread's latest, as its one
    row, unless the thread shows under its launch here (a launch comes before its reports). An
    older server names the thread only in the key, so each of its reports stays. */
export function forkLastThreadReports<Entry>(
  entries: ReadonlyArray<Entry>,
  read: (entry: Entry) => ForkQuietWakeRead,
): ReadonlySet<Entry> {
  const launched = new Set<ThreadId>();
  const lastByThread = new Map<string, Entry>();
  for (const entry of entries) {
    const fact = read(entry);
    if (fact.kind === "started-launch" && fact.threadId !== null) launched.add(fact.threadId);
    if (fact.kind !== "work-report" || fact.report.requestKind !== null) continue;
    const threadId = fact.report.threadId ?? forkWorkReportThreadId(fact.report.key, launched);
    if (threadId !== null && launched.has(threadId)) continue;
    lastByThread.set(threadId ?? fact.report.key, entry);
  }
  return new Set(lastByThread.values());
}

/** Drops each run from its start: its first message, or the report or notice that woke it, by the
    mode's policy. Entries of the run before its start stay. With `keepRequestReports` (a host
    answers inline) a question or approval report stays, as does a coordinator's delegated
    question: each carries a card. `keep` are reports that stay as their thread's row. */
export function forkWithoutQuietRuns<Entry>(
  entries: ReadonlyArray<Entry>,
  read: (entry: Entry) => ForkQuietWakeRead,
  runIds: ReadonlySet<RunId>,
  mode: ForkQuietWakeMode,
  options: {
    readonly keepRequestReports: boolean;
    readonly keep: ReadonlySet<Entry>;
  },
): ReadonlyArray<Entry> {
  if (runIds.size === 0) return entries;
  const { noticeStartsRun, keepsDelegatedQuestions, reportStartsRun } = QUIET_WAKE_POLICIES[mode];
  const facts = entries.map(read);
  const startIndex = new Map<RunId, number>();
  facts.forEach((fact, index) => {
    const starts =
      fact.kind === "reply" ||
      fact.kind === "prompt" ||
      (reportStartsRun && fact.kind === "work-report") ||
      (noticeStartsRun &&
        (fact.kind === "delegated-question" || fact.kind === "delegated-completion"));
    if (starts && fact.runId !== null && runIds.has(fact.runId) && !startIndex.has(fact.runId)) {
      startIndex.set(fact.runId, index);
    }
  });
  if (startIndex.size === 0) return entries;
  return entries.filter((entry, index) => {
    const fact = facts[index]!;
    const start = fact.runId === null ? undefined : startIndex.get(fact.runId);
    return (
      start === undefined ||
      index < start ||
      options.keep.has(entry) ||
      (options.keepRequestReports && isRequestReport(fact)) ||
      (keepsDelegatedQuestions && fact.kind === "delegated-question")
    );
  });
}

/** One transcript entry, as the quiet compaction rule reads it. */
export type ForkCompactionRead =
  | {
      /** A `/compact` prompt; `idle` when T3 Code sent it for an idle thread. */
      readonly kind: "compact-command";
      readonly runId: RunId | null;
      readonly idle: boolean;
    }
  /** An answered "compact before continuing?" question. */
  | { readonly kind: "resume-answer"; readonly runId: RunId | null }
  | { readonly kind: "compaction"; readonly runId: RunId | null; readonly failed: boolean }
  | null;

/** Why a run compacts: a `/compact` sent without an idle reason, one T3 Code sent for an idle
    thread, an answered "compact before continuing?" question, or the provider on its own. */
export type ForkCompactionSource = "explicit" | "idle" | "resume" | "automatic";

const shownCompactionSources = new Set<ForkCompactionSource>(["explicit", "resume"]);

export interface ForkQuietCompactions<Entry> {
  /** Compaction items and idle `/compact` prompts that draw no row. */
  readonly entries: ReadonlySet<Entry>;
  /** Runs whose compaction draws no row. */
  readonly runIds: ReadonlySet<RunId>;
}

/** In a host, every compaction but an explicit `/compact`, the one an answered resume question
    asked for (its run's next compaction), and any that failed. One without a run stays shown:
    nothing can say why it ran, and no working row could stand in for it. */
export function forkQuietCompactions<Entry>(
  entries: ReadonlyArray<Entry>,
  read: (entry: Entry) => ForkCompactionRead,
): ForkQuietCompactions<Entry> {
  const facts = entries.map(read);
  const commands = new Map<RunId, "explicit" | "idle">();
  for (const fact of facts) {
    if (fact?.kind === "compact-command" && fact.runId !== null) {
      commands.set(fact.runId, fact.idle ? "idle" : "explicit");
    }
  }
  const askedFor = new Set<RunId>();
  const quietEntries = new Set<Entry>();
  const runIds = new Set<RunId>();
  facts.forEach((fact, index) => {
    if (fact === null || fact.runId === null) return;
    const { runId } = fact;
    switch (fact.kind) {
      case "compact-command":
        if (commands.get(runId) !== "idle") return;
        break;
      case "resume-answer":
        askedFor.add(runId);
        return;
      case "compaction": {
        const source: ForkCompactionSource =
          commands.get(runId) ?? (askedFor.delete(runId) ? "resume" : "automatic");
        if (shownCompactionSources.has(source) || fact.failed) return;
        break;
      }
    }
    quietEntries.add(entries[index]!);
    runIds.add(runId);
  });
  return { entries: quietEntries, runIds };
}
