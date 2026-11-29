/**
 * A finished turn's fold row names what the turn did instead of only "Worked for" — see
 * `.fork/customizations.yaml#fork-turn-fold-summary`. Read from the turn's work on the client,
 * no model call: the last thought's heading, else its actions, else nothing (upstream's label).
 */
import {
  liveThoughtLine,
  summarizeToolGroup,
  toolGroupAction,
} from "@t3tools/client-runtime/work-log/presentation";
import { resolveT3McpSummaryAction } from "@t3tools/shared/t3McpToolPresentation";
import { workLogEntryIsToolLike, type WorkLogEntry } from "~/session-logic";
import type { MessageResolver } from "~/i18n/messages";
import { commandWorkDone } from "./backgroundWorkActivity.logic";

export interface ForkTurnFoldSummary {
  readonly text: string;
  readonly duration: string | null;
}

/** Codex opens every thought with a bold heading line; Claude and Gemini write plain prose. */
const THOUGHT_HEADING = /^\s*\*\*[^*\r\n]+\*\*[ \t]*\r?(?:\n|$)/u;
const MAX_CLAUSES = 2;

export function forkTurnFoldLabel({ text, duration }: ForkTurnFoldSummary): string {
  return duration === null ? text : `${text} · ${duration}`;
}

/** Timeline rows re-derive on every streamed delta; a settled turn keeps its entry objects. */
const cache = new WeakMap<
  WorkLogEntry,
  { first: WorkLogEntry; count: number; resolve: MessageResolver; text: string | null }
>();

export function forkTurnFoldSummary(
  entries: ReadonlyArray<WorkLogEntry>,
  resolve: MessageResolver,
): string | null {
  const first = entries[0];
  const last = entries.at(-1);
  if (first === undefined || last === undefined) return null;
  const hit = cache.get(last);
  if (hit?.first === first && hit.count === entries.length && hit.resolve === resolve) {
    return hit.text;
  }
  const text = summarize(entries, resolve);
  cache.set(last, { first, count: entries.length, resolve, text });
  return text;
}

function summarize(entries: ReadonlyArray<WorkLogEntry>, resolve: MessageResolver) {
  // A long turn reaches the client as its first item plus a cursor, so its work can't be read.
  if (entries.some((entry) => entry.projectedItem?.item.deferredWork !== undefined)) return null;
  const heading = entries.findLast(
    (entry) => entry.itemType === "reasoning" && THOUGHT_HEADING.test(entry.detail ?? ""),
  );
  if (heading?.detail) {
    const line = liveThoughtLine(heading.detail);
    if (line) return line;
  }
  return actionsLine(entries, resolve);
}

/** Edits, then commands (named when the shell reader knows them, never as written), then other
    tools that name something; reads and searches lead only when nothing else happened. */
function actionsLine(entries: ReadonlyArray<WorkLogEntry>, resolve: MessageResolver) {
  const tools = entries.filter(
    (entry) =>
      entry.itemType !== "reasoning" &&
      entry.itemType !== "todo_list" &&
      workLogEntryIsToolLike(entry),
  );
  const edits = tools.filter((entry) => toolGroupAction(entry) === "edit");
  const commands = tools.filter((entry) => toolGroupAction(entry) === "command");
  const named = tools.filter((entry) => {
    const action = toolGroupAction(entry);
    if (action === "edit" || action === "command") return false;
    return (action !== "other" && action !== "update") || namesItself(entry);
  });
  const done = [
    ...new Set(
      commands.flatMap((entry) => commandWorkDone(entry.rawCommand ?? entry.command ?? "")),
    ),
  ];
  const clauses = [
    ...(edits.length > 0 ? [summarizeToolGroup(edits, resolve).summary] : []),
    ...(done.length > 0
      ? done
      : commands.length > 0
        ? [summarizeToolGroup(commands, resolve).summary]
        : []),
    ...(named.length > 0 ? [summarizeToolGroup(named, resolve).summary] : []),
  ].slice(0, MAX_CLAUSES);
  if (clauses.length === 0) return null;
  const line = clauses
    .map((clause, index) =>
      index === 0 ? clause : clause.charAt(0).toLowerCase() + clause.slice(1),
    )
    .join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** A T3 tool or an integration's tool, which upstream's summary names ("Created 2 threads",
    "Used Figma"); any other unclassified tool would only read "Performed 1 other action". */
function namesItself(entry: WorkLogEntry): boolean {
  if (entry.toolSource !== undefined) return true;
  const item = entry.structuredPayload;
  return (
    item?.type === "dynamic_tool" && resolveT3McpSummaryAction(item.toolName, item.input) !== null
  );
}
