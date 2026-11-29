/**
 * Bots — see `.fork/customizations.yaml#fork-bots`. A bot is a thread tagged `bot`: today every
 * one the sidebar lists is a sprint (`fork-sprints`), which runs in its own folder.
 */
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts";
import { isForkBotThread } from "@t3tools/shared/forkBotTags";
import * as DateTime from "effect/DateTime";

import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";

/** The part of a thread shell bots read. Its `latestVisibleMessage` is the bot's latest report:
    the server fills it for bots only, skipping quiet wakes (orchestration-v2/forkBotReport). */
export type BotShell = Pick<OrchestrationV2ThreadShell, "tags" | "latestVisibleMessage">;

export function isBotThread(shell: Pick<BotShell, "tags">): boolean {
  return isForkBotThread(shell.tags);
}

/** A bot the sidebar lists: a live sprint. An archived one's work is ordinary threads again,
    everywhere, and so is the work of a Petal left from before Petals were removed. */
export function isListedBot(thread: {
  readonly archivedAt: string | null;
  readonly source: Pick<BotShell, "tags">;
}): boolean {
  return thread.archivedAt === null && isSprintThread(thread.source);
}

/** Whether a bot's latest report arrived after the thread was last opened. Server clock on both
    sides, so every device agrees. Never opened reads as read, like other threads. */
export function hasUnreadBotReport(shell: BotShell, lastVisitedAt: string | undefined): boolean {
  const report = shell.latestVisibleMessage;
  if (report === null || report === undefined || lastVisitedAt === undefined) return false;
  const visitedAt = Date.parse(lastVisitedAt);
  return Number.isNaN(visitedAt) || DateTime.toEpochMillis(report.updatedAt) > visitedAt;
}

/** Whether a bot's latest run brought no new report: its report predates the run, or it has
    none. Stateless, so a completion that becomes eligible later (background work still
    settling) is judged the same as when the run ended. */
export function isQuietBotCompletion(
  shell: BotShell,
  latestRun: { readonly requestedAt: string | null; readonly startedAt: string | null } | null,
): boolean {
  const report = shell.latestVisibleMessage;
  if (report === null || report === undefined) return true;
  const runAt = Date.parse(latestRun?.requestedAt ?? latestRun?.startedAt ?? "");
  return !Number.isNaN(runAt) && DateTime.toEpochMillis(report.updatedAt) < runAt;
}

/** A folder name from the bot's name, made unique by a slice of its thread id. */
export function botFolderName(name: string, threadId: string): string {
  const words = name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .slice(0, 5)
    .join("-")
    .slice(0, 40)
    .replace(/-+$/, "");
  const id = threadId
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(-8);
  return [words, id].filter(Boolean).join("-");
}
