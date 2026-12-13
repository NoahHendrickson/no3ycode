/**
 * The no3y transcript's live status line, ported from the Mac's fork-working-row-last — see
 * `.fork/customizations.yaml#no3y-mobile-redesign`. The feed's derivation is untouched: its one
 * live row (thinking, or the running tool) moves to the end so an open group sits above it.
 */

import type {
  PendingFoldFeedEntry,
  PendingThreadFeedEntry,
} from "../src/features/threads/pending-thread-feed";

/** The id upstream's feed derivation gives its single live row (threadActivity's LIVE_ACTIVITY_ROW_ID). */
export const NO3Y_LIVE_ROW_ID = "live-activity-row";

/** Starts the id of the running tool's row, which the live presentation puts over that line. */
export const NO3Y_LIVE_TOOL_PREFIX = "work-live:";

/** The live line is measured, not fixed-height, and estimates from its own average (~40pt, not 180). */
export const NO3Y_LIVE_ROW_TYPE = "no3y-live";

export function isNo3yLiveRow(no3y: boolean, row: { readonly id: string }): boolean {
  return no3y && row.id === NO3Y_LIVE_ROW_ID;
}

// Keyed by the derived rows, which the feed cache returns unchanged until they change.
const reordered = new WeakMap<object, unknown>();

export function no3yLiveRowLast<Row extends { readonly id: string }>(rows: Row[]): Row[] {
  const index = rows.findIndex((row) => row.id === NO3Y_LIVE_ROW_ID);
  if (index < 0 || index === rows.length - 1) return rows;
  const cached = reordered.get(rows) as Row[] | undefined;
  if (cached) return cached;
  const next = [...rows.slice(0, index), ...rows.slice(index + 1), rows[index]!];
  reordered.set(rows, next);
  return next;
}

type LiveRows = ReadonlyArray<PendingThreadFeedEntry | PendingFoldFeedEntry>;
type ThinkingRow = Extract<PendingThreadFeedEntry, { readonly type: "thinking" }>;
type WorkRow = Extract<PendingThreadFeedEntry, { readonly type: "work-toggle" | "activity-group" }>;
const presented = new WeakMap<object, { key: string; rows: LiveRows }>();
// The live row is copied once per seed, so only a new seed re-renders it.
const stampedLive = new WeakMap<object, { readonly seed: string; readonly row: LiveRow }>();
const wordSeeds = new WeakMap<object, string>();
type LiveRow = LiveRows[number];

// A group's id holds while it grows, so its newest activity or count marks each new tool.
function rowSeed(row: LiveRow | undefined): string {
  if (row?.type === "activity-group") return row.activities.at(-1)?.id ?? row.id;
  if (row?.type === "work-toggle") return `${row.id}:${row.hiddenCount}:${row.summary}`;
  return row?.id ?? "";
}

function stamped(live: LiveRow, above: LiveRow | undefined): LiveRow {
  const seed = live.type === "work-toggle" ? `${live.groupId}:${live.hiddenCount}` : rowSeed(above);
  const prior = stampedLive.get(live);
  if (prior?.seed === seed) return prior.row;
  const row = { ...live };
  stampedLive.set(live, { seed, row });
  wordSeeds.set(row, seed);
  return row;
}

/** Picks the live row's thinking word (forkThinkingWord); it changes only when something lands. */
export function no3yLiveWordSeed(row: object): string {
  return wordSeeds.get(row) ?? "";
}

/**
 * The no3y live turn: the status line owns the timer, so the live fold (kept only to host the setup
 * chip) and the pending placeholder drop; a running tool stays a row with Thinking below it. Runs
 * after the pending-turn appender, which reads the live fold to know a run is under way.
 */
export function no3yLivePresentation(
  rows: LiveRows,
  input: {
    readonly startedAt: string | null;
    readonly keepLiveFold: boolean;
    readonly liveUnavailable: boolean;
  },
): LiveRows {
  const key = `${input.startedAt}|${input.keepLiveFold}|${input.liveUnavailable}`;
  const cached = presented.get(rows);
  if (cached?.key === key) return cached.rows;
  const next: Array<PendingThreadFeedEntry | PendingFoldFeedEntry> = [];
  for (const row of rows) {
    if (row.type === "pending-fold") continue;
    if (row.type === "run-fold" && row.workingSince !== undefined && !input.keepLiveFold) continue;
    if (row.id !== NO3Y_LIVE_ROW_ID) {
      if (
        input.liveUnavailable &&
        row.type === "activity-group" &&
        row.activities.some((a) => a.live)
      ) {
        next.push({
          ...row,
          activities: row.activities.map((a) => (a.live ? { ...a, live: false } : a)),
        });
      } else next.push(row);
      continue;
    }
    const tool = liveToolRow(row, input.liveUnavailable);
    if (input.liveUnavailable) {
      if (tool) next.push(tool);
      continue;
    }
    if (tool === null || input.startedAt === null) {
      next.push(row);
      continue;
    }
    const thinking: ThinkingRow = {
      type: "thinking",
      id: NO3Y_LIVE_ROW_ID,
      createdAt: input.startedAt,
      runId: tool.runId,
    };
    next.push(tool, thinking);
  }
  const liveIndex = next.findIndex((row) => row.id === NO3Y_LIVE_ROW_ID);
  if (liveIndex >= 0 && input.startedAt !== null) {
    next[liveIndex] = stamped(next[liveIndex]!, next[liveIndex - 1]);
  }
  const result =
    next.length === rows.length && next.every((row, i) => row === rows[i]) ? rows : next;
  presented.set(rows, { key, rows: result });
  return result;
}

/** The live row as an ordinary transcript row, or null when it stays the status line. */
function liveToolRow(row: PendingThreadFeedEntry, liveUnavailable: boolean): WorkRow | null {
  if (row.type === "work-toggle") {
    if (row.summaryKind === "reasoning" && !liveUnavailable) return null;
    // Upstream shimmers a finished tail too; below the split, only the status line animates.
    return { ...row, id: `${NO3Y_LIVE_TOOL_PREFIX}${row.groupId}`, shimmer: false };
  }
  if (row.type === "activity-group") {
    const groupId = row.activities[0]?.groupStandIn?.groupId;
    if (groupId === undefined) return null;
    return {
      ...row,
      id: `${NO3Y_LIVE_TOOL_PREFIX}${groupId}`,
      activities: row.activities.map((activity) => ({
        ...activity,
        live: !liveUnavailable && activity.live && activity.lifecycleStatus === "inProgress",
      })),
    };
  }
  return null;
}

/** The turn's timer: "42s", "3m 05s", "1h 02m". */
export function no3yTurnTimerLabel(startedAt: string, nowMs: number): string {
  const startedAtMs = Date.parse(startedAt);
  const total =
    Number.isFinite(startedAtMs) && nowMs > startedAtMs
      ? Math.floor((nowMs - startedAtMs) / 1_000)
      : 0;
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}m ${String(total % 60).padStart(2, "0")}s`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
