import {
  presentPendingBackgroundWork,
  type PendingBackgroundWorkItem,
} from "@t3tools/client-runtime/state/thread-execution";
import type {
  OrchestrationV2PendingBackgroundTask,
  OrchestrationV2Run,
  OrchestrationV2Subagent,
} from "@t3tools/contracts/orchestrationV2";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { resolveSubagentStopTarget } from "@t3tools/client-runtime/state/thread-subagents";
import { forkShellCommandParsing as shell } from "@t3tools/client-runtime/work-log/command-label";

import { forkSubagentRowFromAgent, type ForkSubagentTreeRow } from "./forkSubagentTree";

/** A background task, with its transcript card row when the task is a subagent's. */
export interface ComposerBackgroundWorkItem extends PendingBackgroundWorkItem {
  readonly subagent?: ForkSubagentTreeRow | undefined;
  /** How to stop this subagent alone; null or absent when only a whole-thread Stop reaches it. */
  readonly stopTarget?: ComposerSubagentStopTarget | null | undefined;
}

export type ComposerSubagentStopTarget = NonNullable<ReturnType<typeof resolveSubagentStopTarget>>;

const LIVE_SUBAGENT_STATUSES: ReadonlySet<OrchestrationV2Subagent["status"]> = new Set([
  "pending",
  "running",
  "waiting",
]);

// The runs deriveThreadPendingBackgroundTasks treats as live, whose items it leaves out as foreground.
const LIVE_RUN_STATUSES: ReadonlySet<OrchestrationV2Run["status"]> = new Set([
  "queued",
  "preparing",
  "starting",
  "running",
]);

/** A follow-up delegation reuses its child thread, so the live record wins over a finished one. */
function subagentForChildThread(
  childThreadId: ThreadId | undefined,
  subagents: ReadonlyArray<OrchestrationV2Subagent>,
): OrchestrationV2Subagent | undefined {
  if (childThreadId === undefined) return undefined;
  const matches = subagents.filter((candidate) => candidate.childThreadId === childThreadId);
  return (
    matches.find((candidate) => LIVE_SUBAGENT_STATUSES.has(candidate.status)) ?? matches.at(-1)
  );
}

/** What the chip lists: the pending list, plus a live run's own subagents, which that list leaves
 * out as foreground work. Each subagent is matched to its record once and carries its card row.
 * Once the run settles only the pending list counts, so a record that lost its end cannot hold
 * the chip up. */
export function composerBackgroundWorkItems(
  pendingTasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>,
  subagents: ReadonlyArray<OrchestrationV2Subagent> | null | undefined,
  runs: ReadonlyArray<Pick<OrchestrationV2Run, "id" | "status">> | null | undefined,
): ReadonlyArray<ComposerBackgroundWorkItem> {
  const agents = subagents ?? [];
  const agentByTaskId = new Map<string, OrchestrationV2Subagent>();
  const claimedAgentIds = new Set<string>();
  const claimedThreadIds = new Set<ThreadId>();
  for (const task of pendingTasks) {
    if (task.kind !== "subagent") continue;
    const byThread = subagentForChildThread(task.childThreadId, agents);
    const byId = agents.find(
      (candidate) =>
        candidate.id === task.taskId || candidate.nativeTaskRef?.nativeId === task.taskId,
    );
    for (const agent of [byThread, byId]) if (agent) claimedAgentIds.add(agent.id);
    if (task.childThreadId !== undefined) claimedThreadIds.add(task.childThreadId);
    const agent =
      (byThread && LIVE_SUBAGENT_STATUSES.has(byThread.status) ? byThread : undefined) ??
      byId ??
      byThread;
    if (agent) agentByTaskId.set(task.taskId, agent);
  }
  const liveRunIds = new Set(
    (runs ?? []).filter((run) => LIVE_RUN_STATUSES.has(run.status)).map((run) => run.id),
  );
  const tasks = [...pendingTasks];
  for (const agent of agents) {
    if (
      agent.runId === null ||
      !liveRunIds.has(agent.runId) ||
      !LIVE_SUBAGENT_STATUSES.has(agent.status) ||
      claimedAgentIds.has(agent.id) ||
      (agent.childThreadId !== null && claimedThreadIds.has(agent.childThreadId))
    ) {
      continue;
    }
    const description = agent.title?.trim() || agent.prompt.trim();
    tasks.push({
      taskId: agent.id,
      kind: "subagent",
      ...(description.length === 0 ? {} : { description }),
      ...(agent.childThreadId === null ? {} : { childThreadId: agent.childThreadId }),
    });
    agentByTaskId.set(agent.id, agent);
  }
  // The presenter labels and orders the rows; each subagent row then takes its matched record.
  return (presentPendingBackgroundWork(tasks)?.items ?? []).map((item) => {
    const agent = agentByTaskId.get(item.taskId);
    if (agent === undefined) return item;
    return {
      ...item,
      childThreadId: item.childThreadId ?? agent.childThreadId ?? undefined,
      subagent: forkSubagentRowFromAgent(agent),
      stopTarget: resolveSubagentStopTarget(agent),
    };
  });
}

/** The first index from which every token is a redirection, or null when the command has none. */
function redirectionTailStart(
  tokens: ReadonlyArray<string>,
  redirections: ReadonlyMap<number, boolean>,
): number | null {
  for (let start = 1; start < tokens.length; start++) {
    let index = start;
    while (index < tokens.length) {
      const next = shell.indexAfterShellRedirection(tokens, index, redirections);
      if (next === null || next > tokens.length) break;
      index = next;
    }
    if (index === tokens.length) return start;
  }
  return null;
}

/** The two chips: subagents, and everything else (monitors, commands) as monitoring. */
export function splitComposerBackgroundWork(items: ReadonlyArray<ComposerBackgroundWorkItem>): {
  readonly subagents: ReadonlyArray<ComposerBackgroundWorkItem>;
  readonly monitoring: ReadonlyArray<ComposerBackgroundWorkItem>;
} {
  return {
    subagents: items.filter((item) => item.kind === "subagent"),
    monitoring: items.filter((item) => item.kind !== "subagent"),
  };
}

/** Each provider's brand colour (ComposerShell.css). Grok's and Cursor's are black and white, so
 * they have none. */
const PROVIDER_BRAND: Readonly<Record<string, string | undefined>> = {
  claudeAgent: "var(--fork-provider-brand-claude)",
  codex: "var(--fork-provider-brand-codex)",
  antigravity: "var(--fork-provider-brand-antigravity)",
  opencode: "var(--fork-provider-brand-opencode)",
  pi: "var(--fork-provider-brand-pi)",
  muse: "var(--fork-provider-brand-muse)",
  kiro: "var(--fork-provider-brand-kiro)",
};
const BRANDS = Object.values(PROVIDER_BRAND);

export interface ComposerSubagentProvider {
  readonly key: string;
  /** Its brand colour as CSS, or null for one with none. */
  readonly brand: string | null;
  readonly count: number;
  /** One of its subagents, whose mark stands for the provider. */
  readonly member: ForkSubagentTreeRow;
}

/** The providers these subagents run on, in a fixed order so the chip holds still as they come and
 * go. A subagent whose record has not loaded yet is left out, so the chip keeps its colour until
 * the provider is known. A linked environment names its provider only as a label, so those count
 * together. */
export function composerSubagentProviders(
  subagents: ReadonlyArray<ComposerBackgroundWorkItem>,
): ReadonlyArray<ComposerSubagentProvider> {
  const providers = new Map<string, ComposerSubagentProvider>();
  for (const { subagent } of subagents) {
    if (subagent === undefined) continue;
    const key = subagent.remote === undefined ? subagent.driver : "";
    const known = providers.get(key);
    providers.set(key, {
      key,
      brand: PROVIDER_BRAND[key] ?? null,
      count: (known?.count ?? 0) + 1,
      member: known?.member ?? subagent,
    });
  }
  const rank = ({ brand }: ComposerSubagentProvider) =>
    brand === null ? BRANDS.length : BRANDS.indexOf(brand);
  return [...providers.values()].toSorted(
    (a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key),
  );
}

/** Every subagent's own stop, or null when one has none, since only the whole-thread Stop
 * reaches that one. */
export function composerSubagentStopTargets(
  subagents: ReadonlyArray<ComposerBackgroundWorkItem>,
): ReadonlyArray<ComposerSubagentStopTarget> | null {
  const targets = subagents.flatMap((item) => (item.stopTarget ? [item.stopTarget] : []));
  return targets.length > 0 && targets.length === subagents.length ? targets : null;
}

/** A background command as its gist for the work list: no `cd <dir> &&` lead-in, and a single
 * command loses its trailing redirects and `&`. `vp run dev --no-seed 2>&1` reads
 * `vp run dev --no-seed`. Anything the shell reader cannot settle stays as written. */
export function glanceCommandLabel(command: string): string {
  let label = command.trim();
  for (;;) {
    const split = shell.splitFirstShellCommand(label);
    if (split.remainingCommand === null) {
      if (split.separator === "&") label = split.firstCommand.trim();
      break;
    }
    const tokens = shell.tokenizeShellCommand(split.firstCommand);
    const leadingCd =
      (split.separator === "&&" || split.separator === ";") &&
      tokens?.length === 2 &&
      tokens[0] === "cd";
    if (!leadingCd) return label;
    label = split.remainingCommand;
  }

  // The tokenizer reads a quote inside `$(...)` as closing the outer one, so a redirect-looking
  // word there could be quoted text.
  if (label.includes("$(") || label.includes("`")) return label;
  const redirections = new Map<number, boolean>();
  const tokens = shell.tokenizeShellCommand(label, { redirections, hasCommandSubstitution: false });
  const start = tokens === null ? null : redirectionTailStart(tokens, redirections);
  if (tokens === null || start === null) return label;
  const kept = JSON.stringify(tokens.slice(0, start));
  // Drop whole words from the end until what is left reads as exactly the kept tokens.
  for (let cut = label; /\s/u.test(cut);) {
    cut = cut.replace(/\s+\S*$/u, "");
    const cutTokens = shell.tokenizeShellCommand(cut);
    if (cutTokens === null || cutTokens.length < start) break;
    if (JSON.stringify(cutTokens) === kept) return cut;
  }
  return label;
}
