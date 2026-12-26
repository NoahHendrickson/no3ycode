/**
 * Even transcript spacing — see `.fork/customizations.yaml#fork-transcript-spacing`.
 * Rows top up the space above them to 24px; a request card keeps 24px too, and 48px above the
 * next turn's words, so it reads with the reply over it.
 */
import type { CSSProperties } from "react";
import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import { forkWorkReportOfWorkEntry } from "./forkWorkReports";
import type { ForkThreadHost } from "./threadLaunchCards/forkThreadHost";

const FORK_TRANSCRIPT_GAP = 24;
const CARD_TO_NEXT_TURN_GAP = 48;

type Spacing = "reply" | "work" | "compaction" | "live" | "other";

/** What a row already draws above and below its content, and how it is spaced. */
interface Box {
  readonly spacing: Spacing;
  readonly top: number;
  readonly bottom: number;
  /** The row can draw a thread's request card; only the live row knows whether it does. */
  readonly mayDrawCard?: boolean;
}

/** A row's top-up, and the room a request card in it takes above and below. */
interface Gaps {
  readonly top: number;
  readonly cardAbove: number;
  readonly cardBelow: number;
}

type SpacedRow = MessagesTimelineRow & { readonly forkGaps: Gaps };

// Mirrors upstream's paddings, each pinned by the fork-transcript-spacing guard:
// TimelineRowContent's pb-* chain, WorkLogBlock's pb-*, a reply's or ungrouped
// WorkLogRow's and a subagent line's py-0.5, a reasoning trace's py-1, the line's pt-1, a
// compaction's py-1 around its WorkLogRow.
function boxOf(row: MessagesTimelineRow, host: ForkThreadHost | null): Box {
  switch (row.kind) {
    case "message": {
      const outer = row.groupedWithNext
        ? 4
        : row.message.role === "assistant" && !row.showAssistantMeta
          ? 8
          : 16;
      return row.message.role === "assistant"
        ? { spacing: "reply", top: 2, bottom: outer + 2 }
        : { spacing: "other", top: 0, bottom: outer };
    }
    case "sent-message":
      return { spacing: "reply", top: 2, bottom: 8 + 2 };
    case "work": {
      const block = row.continuesWorkLog ? 0 : row.isExpandedToolGroup ? 4 : 8;
      if (!row.isExpandedToolGroup) {
        // A notification is always alone in its row. A thread's report draws no padding of its own.
        const entry = row.groupedEntries[0];
        const report = entry === undefined ? null : forkWorkReportOfWorkEntry(entry);
        return report === null
          ? { spacing: "work", top: 2, bottom: block + 2 }
          : {
              spacing: "work",
              top: 0,
              bottom: block,
              mayDrawCard: host !== null && report.requestKind !== null,
            };
      }
      // An expanded group's list draws py-0; a reasoning trace is one py-1 WorkLogDetails.
      const trace = row.groupedEntries.every((entry) => entry.itemType === "reasoning") ? 4 : 0;
      return { spacing: "work", top: 0, bottom: block + trace };
    }
    case "work-live":
    case "work-toggle":
    case "thinking":
      return {
        spacing: "work",
        top: 2,
        bottom: (row.continuesWorkLog || row.expanded === true ? 0 : 8) + 2,
      };
    case "working":
      // Only the threads its turn started can follow it, and they add no gap.
      return { spacing: "live", top: 4, bottom: 0 };
    case "event":
      // A subagent's start line is spaced as a tool row: WorkLogBlock's pb-2 around its py-0.5.
      return row.projectedItem.item.type === "subagent"
        ? { spacing: "work", top: 2, bottom: (row.continuesWorkLog ? 0 : 8) + 2 }
        : { spacing: "other", top: 0, bottom: 8 };
    case "context-compaction":
      return { spacing: "compaction", top: 4 + 2, bottom: 8 + 4 + 2 };
    case "turn-fold":
      return { spacing: "other", top: 0, bottom: 6 };
    case "worktree-setup":
    case "attempt-fold":
    case "html-render":
    case "home-widget":
    case "mcp-app":
    case "viewed-images":
      return { spacing: "other", top: 0, bottom: 8 };
    default:
      return { spacing: "other", top: 0, bottom: 16 };
  }
}

function gapBetween(above: Box | undefined, below: Box): number {
  if (above === undefined) return 0;
  const spaced =
    below.spacing === "live" ||
    (above.spacing !== below.spacing &&
      above.spacing !== "live" &&
      above.spacing !== "other" &&
      below.spacing !== "other");
  return spaced ? Math.max(0, FORK_TRANSCRIPT_GAP - (above.bottom + below.top)) : 0;
}

/** The room a request card on one side adds to reach `gap`. Two rows that may each draw one add half
    each, so beside a request row that ends up drawing no card the gap is half. */
function cardRoom(
  above: Box | undefined,
  below: Box | undefined,
  gap = FORK_TRANSCRIPT_GAP,
): number {
  if (above === undefined || below === undefined) return 0;
  const drawn = above.bottom + gapBetween(above, below) + below.top;
  const room = Math.max(0, gap - drawn);
  return above.mayDrawCard && below.mayDrawCard ? room / 2 : room;
}

function gapsOf(above: Box | undefined, box: Box, below: Box | undefined): Gaps | null {
  const top = gapBetween(above, box);
  const cardAbove = box.mayDrawCard ? cardRoom(above, box) : 0;
  // Its own turn's words all come above a card (placeRowsAtRunEnds).
  const nextTurn = below?.spacing === "reply" || below?.spacing === "other";
  const cardBelow = box.mayDrawCard
    ? cardRoom(box, below, nextTurn ? CARD_TO_NEXT_TURN_GAP : undefined)
    : 0;
  return top + cardAbove + cardBelow === 0 ? null : { top, cardAbove, cardBelow };
}

// A row whose gap changes is handed to the list as a copy, so its memoised
// content re-renders; rows whose gap holds keep their identity.
const spacedRows = new WeakMap<
  MessagesTimelineRow[],
  { readonly host: ForkThreadHost | null; readonly rows: MessagesTimelineRow[] }
>();
const copies = new WeakMap<MessagesTimelineRow, SpacedRow>();

function spacedRow(row: MessagesTimelineRow, gaps: Gaps): SpacedRow {
  const copy = copies.get(row);
  if (
    copy?.forkGaps.top === gaps.top &&
    copy.forkGaps.cardAbove === gaps.cardAbove &&
    copy.forkGaps.cardBelow === gaps.cardBelow
  ) {
    return copy;
  }
  const next = { ...row, forkGaps: gaps };
  copies.set(row, next);
  return next;
}

export function forkSpaceTranscript(
  rows: MessagesTimelineRow[],
  host: ForkThreadHost | null,
): MessagesTimelineRow[] {
  const cached = spacedRows.get(rows);
  if (cached?.host === host) return cached.rows;
  // Most rows keep their gap; only allocate once one needs a copy.
  let result: MessagesTimelineRow[] | null = null;
  let above: Box | undefined;
  let box = rows[0] && boxOf(rows[0], host);
  for (let index = 0; box !== undefined; index += 1) {
    const row = rows[index]!;
    const nextRow = rows[index + 1];
    const below = nextRow && boxOf(nextRow, host);
    const gaps = gapsOf(above, box, below);
    const next = gaps === null ? row : spacedRow(row, gaps);
    if (next !== row && result === null) result = rows.slice(0, index);
    result?.push(next);
    above = box;
    box = below;
  }
  const spaced = result ?? rows;
  spacedRows.set(rows, { host, rows: spaced });
  return spaced;
}

export function forkTranscriptGapStyle(row: MessagesTimelineRow): CSSProperties | undefined {
  if (!("forkGaps" in row)) return undefined;
  const { top, cardAbove, cardBelow } = (row as SpacedRow).forkGaps;
  if (cardAbove + cardBelow === 0) return { paddingTop: top };
  // Read by the card's frame (ForkThreadRequestCard), so a row that draws none takes no room.
  return {
    paddingTop: top,
    "--fork-request-card-above": `${cardAbove}px`,
    "--fork-request-card-below": `${cardBelow}px`,
  } as CSSProperties;
}
