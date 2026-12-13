/**
 * Even spacing between messages, subagent cards, tool rows and the live status line
 * — see `.fork/customizations.yaml#no3y-mobile-redesign`. Tool rows have fixed list sizes, so
 * the space goes on their measured neighbours.
 */
import type { ThreadFeedRow } from "../src/features/threads/pending-thread-feed";
import { cacheLast } from "./no3yPerfCache";
import { scaledTypographyLineHeight } from "../src/lib/appearancePreferences";
import { deriveThreadWorkLogSizing, THREAD_WORK_ROW_MIN_HEIGHT } from "../src/lib/layout";
import { MOBILE_TYPOGRAPHY } from "../src/lib/typography";
import { NO3Y_LIVE_ROW_ID } from "./no3yLiveStatus";

export const NO3Y_TRANSCRIPT_GAP = 16;

/** Around a thread's question or approval card, as on the Mac (fork-transcript-spacing); more above
    the next turn's words, so the card reads with the reply over it. */
const CARD_GAP = 24;
const CARD_TO_NEXT_TURN_GAP = 48;

/** Copy and fork under a message, a step up from upstream's 28pt button and 13pt glyph. */
export const NO3Y_MESSAGE_ACTION_SIZE = { button: 32, icon: 16 } as const;

/**
 * Inline code's chip in a reply: rounder than the native 2pt default, with room either side, at
 * 0.95 of the body (upstream 0.9), and hugging the code, so chips on consecutive lines keep a gap.
 * File chips and the subagent capsule take its scale; fork/no3yChipHeight gives all three one height.
 */
export const NO3Y_INLINE_CODE_CHIP = {
  radius: 5,
  paddingHorizontal: 6,
  fontScale: 0.95,
} as const;

/** How far a footer row shifts so its outer glyph, not the button around it, meets the text edge. */
export const NO3Y_MESSAGE_ACTION_INSET =
  (NO3Y_MESSAGE_ACTION_SIZE.button - NO3Y_MESSAGE_ACTION_SIZE.icon) / 2;

/** Tool-row labels and thinking text at the reply's paragraph size: MOBILE_TYPOGRAPHY.body, which the sizing below reads. */
export const NO3Y_WORK_TEXT_CLASS = "text-base";

/** Tool rows set in the reply's body size, so a row only locks to its fixed height when body text fits. */
export function deriveNo3yWorkRowSizing(input: {
  readonly baseFontSize: number;
  readonly fontScale: number;
}) {
  const sizing = deriveThreadWorkLogSizing(input);
  const lineHeight = scaledTypographyLineHeight(MOBILE_TYPOGRAPHY.body, input.baseFontSize);
  return {
    ...sizing,
    estimatedRowHeight: Math.max(
      THREAD_WORK_ROW_MIN_HEIGHT,
      Math.ceil(lineHeight * input.fontScale),
    ),
    fixedRowHeight:
      input.fontScale <= 1 && lineHeight <= THREAD_WORK_ROW_MIN_HEIGHT
        ? THREAD_WORK_ROW_MIN_HEIGHT
        : undefined,
  };
}

/**
 * `work-block` is a tool row that keeps its own `mb-1`; `work` has none. `user-grouped` is a
 * prompt sitting close to its own response (`mb-1` instead of `mb-2`). `fold` is a turn's
 * "Worked for" row, live or settled, so its spacing holds when the turn settles.
 */
export type No3yRowKind =
  | "reply"
  | "user"
  | "user-grouped"
  | "work"
  | "work-block"
  | "subagent"
  | "fold"
  | "live"
  | "rows"
  | "card"
  | "other";

export interface No3yRowGap {
  readonly top: number;
  readonly bottom: number;
  /** Before a fold, the margin under a reply's copy and fork footer in place of its `mb-5`; it
   * applies only when the reply draws that footer. */
  readonly footer?: number;
  /** The room of a host's standing thread rows or request card, drawn by them: either can end up
   * drawing nothing, which leaves `empty`: the space its neighbours would have had without it. */
  readonly room?: { readonly above: number; readonly below: number; readonly empty: number };
}

type SpacedRow = ThreadFeedRow & {
  readonly userMessageGrouping?: { readonly groupedWithNext: boolean };
};

export function no3yRowKind(row: SpacedRow): No3yRowKind {
  if (row.id === NO3Y_LIVE_ROW_ID) return "live";
  switch (row.type) {
    case "message":
      if (row.message.role === "user") {
        return row.userMessageGrouping?.groupedWithNext ? "user-grouped" : "user";
      }
      // A reply with no text or attachments yet renders nothing, so it takes no gap.
      return row.message.role === "assistant" &&
        (row.message.text.trim() !== "" || (row.message.attachments?.length ?? 0) > 0)
        ? "reply"
        : "other";
    case "run-fold":
      return "fold";
    case "work-toggle":
    case "thinking":
      return "work";
    case "activity-group":
      if (row.activities[0]?.projectedItem.item.type === "subagent") return "subagent";
      return row.continuesWorkLog ? "work" : "work-block";
    case "no3y-thread-rows":
      return "rows";
    case "no3y-thread-request":
      return "card";
    default:
      return "other";
  }
}

// The bottom margin each kind already draws: replies mb-1, user bubbles mb-2 (mb-1 grouped),
// WorkLogBlock mb-1. A reply with its footer draws mb-5, but it ends a turn, so no tool row or
// live line follows it.
const TRAILING_SPACE: Record<No3yRowKind, number> = {
  reply: 4,
  user: 8,
  "user-grouped": 4,
  work: 0,
  "work-block": 4,
  subagent: 4,
  fold: 0,
  live: 0,
  rows: 0,
  card: 0,
  other: 0,
};

const WORK_BLOCK_SPACE = TRAILING_SPACE["work-block"];

const isWork = (kind: No3yRowKind | undefined) =>
  kind === "work" || kind === "work-block" || kind === "subagent";

const spacedAfterWork = (kind: No3yRowKind | undefined) =>
  kind === "reply" || kind === "user" || kind === "user-grouped" || kind === "subagent";

// "Worked for" sits midway between the turn above and its reply: 27pt of space to the footer's glyphs
// above and to the reply's text below, as measured on an iPhone at the default text size.
const FOOTER_BEFORE_CARD = TRAILING_SPACE.reply;
const FOOTER_BEFORE_FOLD = 6;
const REPLY_AFTER_FOLD = 3;

/** The extra space above and below each row, topping up what its neighbour already draws. */
export function no3yTranscriptGaps(kinds: ReadonlyArray<No3yRowKind>): Array<No3yRowGap | null> {
  return kinds.map((kind, index) => {
    const previous = kinds[index - 1];
    const next = kinds[index + 1];
    const topUp = (above: No3yRowKind) => Math.max(0, NO3Y_TRANSCRIPT_GAP - TRAILING_SPACE[above]);
    /** What the rows either side top each other up by when nothing is between them. */
    const adjacent =
      previous !== undefined &&
      (next === "live" ||
        (previous === "reply" && isWork(next)) ||
        (isWork(previous) && spacedAfterWork(next)) ||
        (previous === "subagent" && isWork(next)))
        ? topUp(previous)
        : 0;
    // Spaced as a tool row is.
    if (kind === "rows") {
      const own = next === "card" ? 0 : WORK_BLOCK_SPACE;
      const above = previous === "reply" ? topUp("reply") : 0;
      const below = next === "reply" || next === "live" ? NO3Y_TRANSCRIPT_GAP : own;
      return { top: 0, bottom: 0, room: { above, below, empty: adjacent } };
    }
    if (kind === "card") {
      const above = previous === undefined ? 0 : CARD_GAP - TRAILING_SPACE[previous];
      const sameTurn = next === "card" || next === "live" || next === "rows" || isWork(next);
      // The next card brings the gap between the two.
      const below =
        next === undefined || next === "card" ? 0 : sameTurn ? CARD_GAP : CARD_TO_NEXT_TURN_GAP;
      // The reply over it gave up its footer's margin for the card's.
      const footer =
        below === CARD_TO_NEXT_TURN_GAP && (previous === "reply" || previous === "card");
      const empty = footer ? NO3Y_TRANSCRIPT_GAP : adjacent;
      return { top: 0, bottom: 0, room: { above, below, empty } };
    }
    let top = 0;
    let bottom = 0;
    if (kind === "live" && previous !== undefined && previous !== "card" && previous !== "rows")
      top = topUp(previous);
    if (previous !== undefined && isWork(previous) && spacedAfterWork(kind)) top = topUp(previous);
    if (kind === "subagent" && (next === "work" || next === "work-block")) bottom = topUp(kind);
    if (kind === "reply" && isWork(next)) bottom = topUp("reply");
    if (kind === "reply" && previous === "fold") top = REPLY_AFTER_FOLD;
    if (kind === "reply" && next === "fold") return { top, bottom, footer: FOOTER_BEFORE_FOLD };
    if (kind === "reply" && next === "card") return { top, bottom, footer: FOOTER_BEFORE_CARD };
    return top > 0 || bottom > 0 ? { top, bottom } : null;
  });
}

const withSpaceAbove = (gap: No3yRowGap, held: No3yRowGap): No3yRowGap => ({
  ...gap,
  top: held.top,
  ...(gap.room && held.room ? { room: { ...gap.room, above: held.room.above } } : {}),
});

/**
 * Hands the list a copy of each row whose gap changed, carrying the gap, so a row re-renders when
 * a neighbour arrives (rows that already have their gap keep their identity). `stillRowId`, the row
 * of a card being answered, keeps the space above it that it had.
 */
export function createNo3yTranscriptSpacing() {
  const copies = new WeakMap<object, unknown>();
  let shown = new Map<string, No3yRowGap>();
  const space = cacheLast(
    (
      rows: ReadonlyArray<SpacedRow>,
      stillRowId: string | null,
    ): ReadonlyArray<SpacedRow & { readonly no3yGap?: No3yRowGap }> => {
      const rowGaps = no3yTranscriptGaps(rows.map(no3yRowKind));
      const still = stillRowId === null ? undefined : shown.get(stillRowId);
      shown = new Map();
      return rows.map((row, index) => {
        let gap = rowGaps[index];
        if (gap && still && row.id === stillRowId) gap = withSpaceAbove(gap, still);
        if (!gap) return row;
        shown.set(row.id, gap);
        const copy = copies.get(row) as (SpacedRow & { readonly no3yGap: No3yRowGap }) | undefined;
        if (
          copy?.no3yGap.top === gap.top &&
          copy.no3yGap.bottom === gap.bottom &&
          copy.no3yGap.footer === gap.footer &&
          copy.no3yGap.room?.above === gap.room?.above &&
          copy.no3yGap.room?.below === gap.room?.below &&
          copy.no3yGap.room?.empty === gap.room?.empty
        ) {
          return copy;
        }
        const next = { ...row, no3yGap: gap };
        copies.set(row, next);
        return next;
      });
    },
  );
  return <Row extends SpacedRow>(
    rows: ReadonlyArray<Row>,
    stillRowId: string | null = null,
  ): ReadonlyArray<Row & { readonly no3yGap?: No3yRowGap }> =>
    space(rows, stillRowId) as ReadonlyArray<Row & { readonly no3yGap?: No3yRowGap }>;
}
