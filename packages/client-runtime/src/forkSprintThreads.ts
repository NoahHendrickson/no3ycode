/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * Sprints — see `.fork/customizations.yaml#fork-sprints`, shared with iOS. A sprint is a bot (tagged
 * `bot`, so the server links, briefs and reports its work) that also carries
 * `sprint`, belongs to a real project, and only acts when its owner or its own work speaks to it.
 */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isForkSprintThread } from "@t3tools/shared/forkBotTags";
import { msg } from "gt-i18n";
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

// A label's emphasis may close before or after the colon.
const GOAL_LINE = /^\s*[-*]?\s*(?:\*\*|__)?Goal(?:\*\*|__)?:(?:\*\*|__)?\s*(.*)$/i;
const LINE_BREAK = /\r?\n/;

/** PLAN.md's lines without their endings, and the ending the file uses, to join them back with. */
function planLines(plan: string): { readonly lines: string[]; readonly eol: string } {
  return { lines: plan.split(LINE_BREAK), eol: plan.includes("\r\n") ? "\r\n" : "\n" };
}

/** The sprint's goal from PLAN.md: its first `Goal:` line, or null when it has none or it is not
    set. Markdown emphasis around the label is allowed, since the sprint rewrites the file. */
export function parseSprintGoal(plan: string): string | null {
  for (const raw of plan.split(LINE_BREAK)) {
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
  const { lines, eol } = planLines(plan);
  const at = lines.findIndex((line) => GOAL_LINE.test(line));
  if (at !== -1) return spliced(lines, at, 1, sprintGoalLine(goal)).join(eol);
  const title = lines.findIndex((line) => line.startsWith("# "));
  return (
    title === -1
      ? [sprintGoalLine(goal), "", ...lines]
      : spliced(lines, title + 1, 0, "", sprintGoalLine(goal))
  ).join(eol);
}

export const threadModelCopy = {
  saveError: msg`Could not save the thread models`,
  conflict: msg`The list changed. Check the current order and try again.`,
  failed: msg`PLAN.md was not changed. Try again.`,
  models: msg`Models for new threads`,
  rule: msg`With multiple models, use the first with at least 20% left and within 20 points of the best.`,
  next: msg`Next`,
  move: msg`Move up`,
  remove: msg`Remove model`,
  unavailable: msg`Unavailable`,
  unknown: msg`Usage unknown`,
  shared: msg`Shared account`,
  ask: msg`If usage is still low or unknown at launch, the coordinator will ask you.`,
  add: msg`Add model`,
  duplicate: msg`This model is already in the list.`,
  save: msg`Save models`,
  cancel: msg`Cancel`,
  loading: msg`Loading…`,
  readError: msg`Could not read PLAN.md.`,
};

export function hasRepeatedThreadModel(models: readonly ModelSelection[]) {
  return models.some((m, i) =>
    models
      .slice(0, i)
      .some((other) => other.instanceId === m.instanceId && other.model === m.model),
  );
}

const NO_THREAD_MODEL =
  "not set. Ask your owner which model the work should run on, then write it here as a modelSelection.";

/** PLAN.md's `Thread model:` line: the selection as JSON in backticks, which the sprint passes to
    `t3_thread_launch` as `modelSelection`, or a note to ask. */
export function sprintThreadModelLine(selection: ModelSelection | null): string {
  return `Thread model: ${selection === null ? NO_THREAD_MODEL : `\`${JSON.stringify(selection)}\``}`;
}

const THREAD_MODEL_LINE = /^\s*[-*]?\s*(?:\*\*|__)?Thread model(?:\*\*|__)?:(?:\*\*|__)?\s*(.*)$/i;
const PACE_LINE = /^\s*[-*]?\s*(?:\*\*|__)?Pace(?:\*\*|__)?:/i;
export const MAX_THREAD_MODELS = 3;
const decodeModelPool = Schema.decodeUnknownOption(
  Schema.Array(ModelSelection).check(Schema.isMinLength(1), Schema.isMaxLength(MAX_THREAD_MODELS)),
);

export function parseSprintThreadModels(plan: string): readonly ModelSelection[] {
  for (const raw of plan.split(LINE_BREAK)) {
    const match = THREAD_MODEL_LINE.exec(raw);
    if (match === null) continue;
    const json = /\[.*\]|\{.*\}/.exec(match[1] ?? "")?.[0];
    if (json === undefined) return [];
    try {
      const value: unknown = JSON.parse(json);
      return Option.getOrElse(decodeModelPool(Array.isArray(value) ? value : [value]), () => []);
    } catch {
      return [];
    }
  }
  return [];
}

export function withSprintThreadModel(
  plan: string,
  selection: ModelSelection | readonly ModelSelection[],
): string {
  const { lines, eol } = planLines(plan);
  const line =
    Array.isArray(selection) && selection.length > 1
      ? "Thread model: `" +
        JSON.stringify(selection) +
        "`. For default launches, pass this list as `modelPool` and omit `modelSelection`."
      : sprintThreadModelLine("instanceId" in selection ? selection : (selection[0] ?? null));
  const at = lines.findIndex((candidate) => THREAD_MODEL_LINE.test(candidate));
  if (at !== -1) return spliced(lines, at, 1, line).join(eol);
  const pace = lines.findIndex((candidate) => PACE_LINE.test(candidate));
  if (pace !== -1) return spliced(lines, pace + 1, 0, line).join(eol);
  const goal = lines.findIndex((candidate) => GOAL_LINE.test(candidate));
  return (goal === -1 ? [line, "", ...lines] : spliced(lines, goal + 1, 0, "", line)).join(eol);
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
function sprintAnswerMatches(said: string): ReadonlyArray<RegExpExecArray> {
  const written = matchesOf(SPRINT_ANSWER_WRITTEN, said);
  return written.length > 0 && written.map((match) => match[0]).join("") === said
    ? written
    : matchesOf(SPRINT_ANSWER, said);
}

// exec rather than matchAll: Hermes' matchAll drops capture details.
function matchesOf(pattern: RegExp, text: string): ReadonlyArray<RegExpExecArray> {
  const each = new RegExp(pattern);
  const matches: RegExpExecArray[] = [];
  for (let match = each.exec(text); match !== null; match = each.exec(text)) matches.push(match);
  return matches;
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
