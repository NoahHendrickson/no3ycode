/**
 * A finished turn's fold row names what the turn did instead of only "Worked for" — see
 * `.fork/customizations.yaml#fork-turn-fold-summary`. Read from the turn's work on the client,
 * no model call: the last thought's heading, else its actions, else nothing (upstream's label).
 * Shared by the Mac (MessagesTimeline.logic) and iOS (work-log/threadFeed).
 */
import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts";
import { resolveT3McpSummaryAction } from "@t3tools/shared/t3McpToolPresentation";
import type { M } from "gt-i18n";

import { commandWorkDone } from "./forkBackgroundWork.ts";
import {
  summarizeToolGroup,
  toolGroupAction,
  workEntryDisplayIndicatesToolFailure,
  type WorkLogPresentationEntry,
} from "./work-log/presentation.ts";

type WorkEntry = WorkLogPresentationEntry & {
  readonly projectedItem?: OrchestrationV2ProjectedTurnItem;
};

export interface ForkTurnFoldSummary {
  readonly text: string;
  readonly duration: string | null;
}

/** Codex opens every thought with a bold heading line; Claude and Gemini write plain prose. */
const THOUGHT_HEADING = /^\s*\*\*([^*\r\n]+)\*\*[ \t]*\r?(?:\n|$)/u;
const MAX_CLAUSES = 2;

/** Timeline rows re-derive on every streamed delta; a settled turn keeps its entry objects. */
const cache = new WeakMap<
  WorkEntry,
  { first: WorkEntry; count: number; resolve: M; text: string | null }
>();

export function forkTurnFoldSummary(entries: ReadonlyArray<WorkEntry>, resolve: M): string | null {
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

function summarize(entries: ReadonlyArray<WorkEntry>, resolve: M) {
  // A long turn reaches the client as its first item plus a cursor until its work is loaded.
  if (entries.some((entry) => entry.projectedItem?.item.deferredWork !== undefined)) return null;
  for (const entry of [...entries].reverse()) {
    if (entry.itemType !== "reasoning") continue;
    const heading = THOUGHT_HEADING.exec(entry.detail ?? "")?.[1]
      ?.replace(/`+/gu, "")
      .trim();
    if (heading) return heading;
  }
  return actionsLine(entries, resolve);
}

/** Edits, then commands (named when the shell reader knows them, never as written), then other
    tools that name something; reads and searches lead only when nothing else happened. A tool
    that failed or was declined did nothing, so it is left out. */
function actionsLine(entries: ReadonlyArray<WorkEntry>, resolve: M) {
  const edits: WorkEntry[] = [];
  const commands: WorkEntry[] = [];
  const named: WorkEntry[] = [];
  for (const entry of entries) {
    if (entry.itemType === "reasoning" || entry.itemType === "todo_list") continue;
    if (!isToolCall(entry) || workEntryDisplayIndicatesToolFailure(entry)) continue;
    const action = toolGroupAction(entry);
    if (action === "edit") edits.push(entry);
    else if (action === "command") commands.push(entry);
    else if ((action !== "other" && action !== "update") || namesItself(entry)) named.push(entry);
  }
  const done = [
    ...new Set(
      commands.flatMap((entry) => commandWorkDone(entry.rawCommand ?? entry.command ?? "")),
    ),
  ];
  const summary = (group: ReadonlyArray<WorkEntry>) =>
    group.length > 0 ? [summarizeToolGroup(group, resolve).summary] : [];
  const clauses = [
    ...summary(edits),
    ...(done.length > 0 ? done : summary(commands)),
    ...summary(named),
  ].slice(0, MAX_CLAUSES);
  if (clauses.length === 0) return null;
  // Upstream's summarizeToolGroup joins its clauses the same way.
  const line = clauses
    .map((clause, index) =>
      index === 0 ? clause : clause.charAt(0).toLowerCase() + clause.slice(1),
    )
    .join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** Notices and checkpoints are "info". So is a created thread on iOS, where the Mac calls it a tool. */
function isToolCall(entry: WorkEntry): boolean {
  return (
    entry.tone !== "info" ||
    entry.itemType === "thread_created" ||
    entry.command !== undefined ||
    entry.requestKind !== undefined
  );
}

/** A T3 tool or an integration's tool, which upstream's summary names ("Created 2 threads",
    "Used Figma"); any other unclassified tool would only read "Performed 1 other action". */
function namesItself(entry: WorkEntry): boolean {
  if (entry.toolSource !== undefined) return true;
  const item = entry.structuredPayload;
  return (
    item?.type === "dynamic_tool" && resolveT3McpSummaryAction(item.toolName, item.input) !== null
  );
}
