/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * Sprints — see `.fork/customizations.yaml#fork-sprints`, shared with iOS. A sprint is a bot (tagged
 * `bot`, so the server links, briefs and reports its work) that also carries
 * `sprint`, belongs to a real project, and only acts when its owner or its own work speaks to it.
 */
import { type EnvironmentId, ModelSelection, type ScopedThreadRef } from "@t3tools/contracts";
import { isForkSprintThread } from "@t3tools/shared/forkBotTags";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

export { FORK_SPRINT_TAG } from "@t3tools/shared/forkBotTags";
/** Where sprint folders live, relative to the No-project workspace root, beside `bots`. */
export const SPRINT_FOLDERS_DIRECTORY = "sprints";
/** The sprint's plan: its goal on the first line under the title, then its phases. */
export const SPRINT_PLAN_FILE = "PLAN.md";
/** What the sprint and every thread it starts should know; threads read it first and add to it. */
export const SPRINT_MEMORY_FILE = "MEMORY.md";
/** One empty marker per file the owner saved from the panel; the turn hook shows the sprint that
    file's new text and removes the marker. */
export const SPRINT_OWNER_EDITS_DIRECTORY = ".claude/owner-edits";

export function isSprintThread(shell: {
  readonly tags?: ReadonlyArray<string> | undefined;
}): boolean {
  return isForkSprintThread(shell.tags);
}

/** Sprints the sidebar lists, oldest first so a sprint keeps its place. */
export function listSidebarSprints<
  T extends {
    readonly archivedAt: string | null;
    readonly createdAt: string;
    readonly source: { readonly tags?: ReadonlyArray<string> | undefined };
  },
>(threads: ReadonlyArray<T>): T[] {
  return threads
    .filter((thread) => thread.archivedAt === null && isSprintThread(thread.source))
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

/** The project a new sprint starts in: the open thread's, when there is one. */
export function sprintDefaultProject<
  T extends {
    readonly environmentId: EnvironmentId;
    readonly id: ScopedThreadRef["threadId"];
    readonly projectId: string;
  },
>(
  threads: ReadonlyArray<T>,
  routeThreadRef: ScopedThreadRef | null,
): { readonly environmentId: string; readonly projectId: string } | null {
  const routeThread =
    routeThreadRef === null
      ? undefined
      : threads.find(
          (thread) =>
            thread.environmentId === routeThreadRef.environmentId &&
            thread.id === routeThreadRef.threadId,
        );
  return routeThread === undefined
    ? null
    : { environmentId: routeThread.environmentId, projectId: routeThread.projectId };
}

const NO_GOAL = "Not set.";

/** `toSpliced`, which Hermes lacks. */
function spliced<T>(
  items: ReadonlyArray<T>,
  start: number,
  deleteCount: number,
  ...added: T[]
): T[] {
  const copy = [...items];
  copy.splice(start, deleteCount, ...added);
  return copy;
}

/** The goal line PLAN.md starts with. */
export function sprintGoalLine(goal: string): string {
  const line = goal.replace(/\s+/g, " ").trim();
  return `Goal: ${line === "" ? NO_GOAL : line}`;
}

// The label's emphasis may close before or after the colon; a CRLF file's lines end in "\r".
const GOAL_LINE = /^\s*[-*]?\s*(?:\*\*|__)?Goal(?:\*\*|__)?:(?:\*\*|__)?\s*(.*?)\r?$/i;

/** `line` in place of `lines[at]`, keeping that line's ending. */
function replacedLine(lines: ReadonlyArray<string>, at: number, line: string): string[] {
  return spliced(lines, at, 1, lines[at]!.endsWith("\r") ? `${line}\r` : line);
}

/** What a new line in `plan` ends with before its "\n": "\r" in a CRLF file. */
function lineEnd(plan: string): string {
  return plan.includes("\r\n") ? "\r" : "";
}

/** The sprint's goal from PLAN.md: its first `Goal:` line, or null when it has none or it is not
    set. Markdown emphasis around the label is allowed, since the sprint rewrites the file. */
export function parseSprintGoal(plan: string): string | null {
  for (const raw of plan.split("\n")) {
    const match = GOAL_LINE.exec(raw);
    if (match === null) continue;
    const goal = (match[1] ?? "").trim();
    return goal === "" || goal.toLowerCase() === NO_GOAL.toLowerCase() ? null : goal;
  }
  return null;
}

/** PLAN.md with its goal set: the first `Goal:` line rewritten, or, when the sprint dropped it, a
    new one under the title. The rest of the file is the sprint's and stays as it is. */
export function withSprintGoal(plan: string, goal: string): string {
  const lines = plan.split("\n");
  const at = lines.findIndex((line) => GOAL_LINE.test(line));
  if (at !== -1) return replacedLine(lines, at, sprintGoalLine(goal)).join("\n");
  const cr = lineEnd(plan);
  const title = lines.findIndex((line) => line.startsWith("# "));
  return title === -1
    ? `${sprintGoalLine(goal)}${cr}\n${cr}\n${plan}`
    : spliced(lines, title + 1, 0, cr, `${sprintGoalLine(goal)}${cr}`).join("\n");
}

const NO_THREAD_MODEL =
  "not set. Ask your owner which model the work should run on, then write it here as a modelSelection.";

/** PLAN.md's `Thread model:` line: the selection as JSON in backticks, which the sprint passes to
    `t3_thread_launch` as `modelSelection`, or a note to ask. */
export function sprintThreadModelLine(selection: ModelSelection | null): string {
  return `Thread model: ${selection === null ? NO_THREAD_MODEL : `\`${JSON.stringify(selection)}\``}`;
}

const THREAD_MODEL_LINE =
  /^\s*[-*]?\s*(?:\*\*|__)?Thread model(?:\*\*|__)?:(?:\*\*|__)?\s*(.*?)\r?$/i;
const PACE_LINE = /^\s*[-*]?\s*(?:\*\*|__)?Pace:/i;
const decodeModelSelection = Schema.decodeUnknownOption(ModelSelection);

/** The model PLAN.md's first `Thread model:` line holds, or null when it has none, is not set or
    does not parse. */
export function parseSprintThreadModel(plan: string): ModelSelection | null {
  for (const raw of plan.split("\n")) {
    const match = THREAD_MODEL_LINE.exec(raw);
    if (match === null) continue;
    const json = /\{.*\}/.exec(match[1] ?? "")?.[0];
    if (json === undefined) return null;
    try {
      return Option.getOrNull(decodeModelSelection(JSON.parse(json)));
    } catch {
      return null;
    }
  }
  return null;
}

/** PLAN.md with its thread model set: the first `Thread model:` line rewritten, or, when the sprint
    dropped it, a new one after the Pace line (else the Goal line, else on top). */
export function withSprintThreadModel(plan: string, selection: ModelSelection): string {
  const lines = plan.split("\n");
  const line = sprintThreadModelLine(selection);
  const at = lines.findIndex((candidate) => THREAD_MODEL_LINE.test(candidate));
  if (at !== -1) return replacedLine(lines, at, line).join("\n");
  const cr = lineEnd(plan);
  const pace = lines.findIndex((candidate) => PACE_LINE.test(candidate));
  if (pace !== -1) return spliced(lines, pace + 1, 0, `${line}${cr}`).join("\n");
  const goal = lines.findIndex((candidate) => GOAL_LINE.test(candidate));
  return goal === -1
    ? `${line}${cr}\n${cr}\n${plan}`
    : spliced(lines, goal + 1, 0, cr, `${line}${cr}`).join("\n");
}

/** `folderName` comes from bots/botThreads botFolderName. Joined with the root's own separator:
    the path is the server's, not the browser's. */
export function sprintFolderPath(scratchWorkspaceRoot: string, folderName: string): string {
  const separator = scratchWorkspaceRoot.includes("\\") ? "\\" : "/";
  const root = scratchWorkspaceRoot.replace(/[\\/]+$/, "");
  return [root, SPRINT_FOLDERS_DIRECTORY, folderName].join(separator);
}

/** Answers the owner gave the sprint's threads directly, from the cards in its conversation; the
    turn hook shows the sprint the file once it changes (its owner-edit marker). */
export const SPRINT_ANSWERS_FILE = "ANSWERS.md";

export interface SprintAnswer {
  readonly question: string;
  readonly answer: string;
}

/** One ANSWERS.md entry's text: each question on one line, an arrow, its answer as JSON; several
    joined by "; ". An approval's question is what it asked to do, its answer the decision. */
export function sprintAnswerLine(answers: ReadonlyArray<SprintAnswer>): string {
  return answers
    .map(
      (entry) => `${entry.question.replace(/\s+/g, " ").trim()} → ${JSON.stringify(entry.answer)}`,
    )
    .join("; ");
}

/** ANSWERS.md's header says its entries run newest first, so the turn hook, which shows a
    changed file from its start, shows the newest answers; a log without it runs oldest first. */
const ANSWERS_NEWEST_FIRST = "Newest first.";

/** A log's entries, newest first, whichever order it was written in. */
function sprintAnswerEntries(log: string): ReadonlyArray<string> {
  const lines = log.split("\n");
  const entries = lines.filter((line) => line.startsWith("- "));
  const newestFirst = lines.some(
    (line) => !line.startsWith("- ") && line.includes(ANSWERS_NEWEST_FIRST),
  );
  return newestFirst ? entries : entries.reverse();
}

// Each question, then its answer as a JSON string (which may hold "; "), as sprintAnswerLine
// writes them; a question may hold " → " itself. A line not all in that form was written by hand,
// with bare words.
const SPRINT_ANSWER_WRITTEN = /(.+?) → ("(?:[^"\\]|\\.)*")(?:; |$)/g;
const SPRINT_ANSWER = /(.+?) → ("(?:[^"\\]|\\.)*"|[^;]*)(?:; |$)/g;

/** The entries of one line, read as written when that form covers the whole line, end to end. */
function sprintAnswerMatches(said: string): ReadonlyArray<RegExpMatchArray> {
  const written = [...said.matchAll(SPRINT_ANSWER_WRITTEN)];
  let end = 0;
  for (const match of written) {
    if (match.index !== end) break;
    end += match[0].length;
  }
  return end === said.length && written.length > 0 ? written : [...said.matchAll(SPRINT_ANSWER)];
}

/** The owner's latest answers to one request in the sprint's ANSWERS.md, keyed as its work report
    is (`threadId:requestId`), or null when there are none. */
export function sprintAnswersFor(
  log: string,
  reportKey: string,
): ReadonlyArray<SprintAnswer> | null {
  const marker = `(${reportKey}): `;
  const line = sprintAnswerEntries(log).find((entry) => entry.includes(marker));
  if (line === undefined) return null;
  const said = line.slice(line.indexOf(marker) + marker.length);
  const answers = [...sprintAnswerMatches(said)].map(([, question = "", raw = ""]) => {
    let answer = raw;
    if (raw.startsWith('"')) {
      try {
        answer = String(JSON.parse(raw));
      } catch {
        // Written by hand: keep the words.
      }
    }
    return { question, answer };
  });
  return answers.length === 0 ? null : answers;
}

/** One line on top of the sprint's ANSWERS.md for an answer the owner gave a thread directly; the
    log keeps the newest `keep` lines under its title. */
export function withSprintAnswer(log: string, line: string, keep = 20): string {
  const entries = [`- ${line}`, ...sprintAnswerEntries(log)].slice(0, keep);
  return `# Answers\n\nYour owner answered these threads directly, from the sprint's conversation. ${ANSWERS_NEWEST_FIRST}\n\n${entries.join("\n")}\n`;
}

/** The marker an owner's save of `relativePath` leaves in SPRINT_OWNER_EDITS_DIRECTORY: one flat
    name per file, `/` written `__`, which the turn hook (sprintSeedFiles) turns back. */
export function sprintOwnerEditMarker(relativePath: string): string {
  return `${SPRINT_OWNER_EDITS_DIRECTORY}/${relativePath.replaceAll("/", "__")}`;
}
