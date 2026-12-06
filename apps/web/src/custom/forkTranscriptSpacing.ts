/**
 * Even transcript spacing — see `.fork/customizations.yaml#fork-transcript-spacing`.
 * Reply text, tool rows and the live status line sit 24px apart. Each row tops up
 * the space its upper neighbour already draws, so only the short gaps grow.
 * A thread's question or approval card keeps the same 24px from whatever it sits between.
 */
import { forkDelegatedQuestionOf } from "@t3tools/client-runtime/fork-work-reports";
import type { CSSProperties } from "react";
import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import { forkWorkReportOfWorkEntry } from "./forkWorkReports";

const FORK_TRANSCRIPT_GAP = 24;

type Spacing = "reply" | "work" | "live" | "other";

/** What a row already draws above and below its content, and how it is spaced. */
interface Box {
  readonly spacing: Spacing;
  readonly top: number;
  readonly bottom: number;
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
// WorkLogRow's and a subagent tree's py-0.5, a reasoning trace's py-1, the line's pt-1.
function boxOf(row: MessagesTimelineRow): Box {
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
      if (!row.isExpandedToolGroup) return { spacing: "work", top: 2, bottom: block + 2 };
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
      // The fold leaves it last, so nothing reads its bottom.
      return { spacing: "live", top: 4, bottom: 0 };
    case "event":
      // A subagent's start line is spaced as a tool row: WorkLogBlock's pb-2 around its py-0.5.
      return row.projectedItem.item.type === "subagent"
        ? { spacing: "work", top: 2, bottom: (row.continuesWorkLog ? 0 : 8) + 2 }
        : { spacing: "other", top: 0, bottom: 8 };
    case "turn-fold":
      return { spacing: "other", top: 0, bottom: 6 };
    case "worktree-setup":
    case "attempt-fold":
    case "html-render":
    case "mcp-app":
    case "viewed-images":
      return { spacing: "other", top: 0, bottom: 8 };
    default:
      return { spacing: "other", top: 0, bottom: 16 };
  }
}

function gapAbove(row: MessagesTimelineRow, previous: MessagesTimelineRow | undefined): number {
  if (previous === undefined) return 0;
  const below = boxOf(row);
  const above = boxOf(previous);
  const spaced =
    below.spacing === "live" ||
    (below.spacing === "reply" && above.spacing === "work") ||
    (below.spacing === "work" && above.spacing === "reply");
  return spaced ? Math.max(0, FORK_TRANSCRIPT_GAP - (above.bottom + below.top)) : 0;
}

/** Whether a row can draw a thread's request card; only the live row knows if it does. */
function mayDrawRequestCard(row: MessagesTimelineRow): boolean {
  if (row.kind !== "work" || row.isExpandedToolGroup) return false;
  return row.groupedEntries.some((entry) => {
    const item = entry.projectedItem?.item;
    if (item?.type !== "notification") return false;
    const report = forkWorkReportOfWorkEntry(entry) ?? forkDelegatedQuestionOf(item);
    return report !== null && report.requestKind !== null;
  });
}

/** What a request card adds between two rows to sit 24px from its neighbour. Between two that may
    each draw one, each adds half, so neither has to know what the other drew. */
function cardRoom(above: MessagesTimelineRow, below: MessagesTimelineRow): number {
  const drawn = boxOf(above).bottom + gapAbove(below, above) + boxOf(below).top;
  const room = Math.max(0, FORK_TRANSCRIPT_GAP - drawn);
  return mayDrawRequestCard(above) && mayDrawRequestCard(below) ? room / 2 : room;
}

function gapsOf(
  row: MessagesTimelineRow,
  previous: MessagesTimelineRow | undefined,
  next: MessagesTimelineRow | undefined,
): Gaps | null {
  const top = gapAbove(row, previous);
  const card = mayDrawRequestCard(row);
  const cardAbove = card && previous !== undefined ? cardRoom(previous, row) : 0;
  const cardBelow = card && next !== undefined ? cardRoom(row, next) : 0;
  return top + cardAbove + cardBelow === 0 ? null : { top, cardAbove, cardBelow };
}

// A row whose gap changes is handed to the list as a copy, so its memoised
// content re-renders; rows whose gap holds keep their identity.
const spacedRows = new WeakMap<MessagesTimelineRow[], MessagesTimelineRow[]>();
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

export function forkSpaceTranscript(rows: MessagesTimelineRow[]): MessagesTimelineRow[] {
  const cached = spacedRows.get(rows);
  if (cached) return cached;
  // Most rows keep their gap; only allocate once one needs a copy.
  let result: MessagesTimelineRow[] | null = null;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    const gaps = gapsOf(row, rows[index - 1], rows[index + 1]);
    const next = gaps === null ? row : spacedRow(row, gaps);
    if (next !== row && result === null) result = rows.slice(0, index);
    result?.push(next);
  }
  const spaced = result ?? rows;
  spacedRows.set(rows, spaced);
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
