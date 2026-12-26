/**
 * The stage's row can hold two inline panels beside the conversation: a bot's Threads panel and
 * the right panel — see `.fork/customizations.yaml#fork-bot-work-threads`. With one open nothing
 * changes. With both, each one's widest leaves the conversation 480px, and a row too narrow for
 * that and both panels' minimums holds only the panel opened last.
 */

/** The conversation's minimum while both panels are open beside it. */
export const CONVERSATION_MIN_BESIDE_TWO_PANELS = 480;
/** The Threads panel is a list: narrower than the right panel. */
export const BOT_THREADS_PANEL_MIN_WIDTH = 280;
export const PROJECT_CHAT_MIN_WIDTH = 320;
export const DETAILS_PANEL_MIN_WIDTH = 280;
/** The right panel's own minimum (usePreviewPanelInlineSize). */
const RIGHT_PANEL_MIN_WIDTH = 360;

/** Whether the row holds the conversation and both panels at their minimums. */
export function stageFitsBothPanels(rowWidth: number): boolean {
  return (
    rowWidth >=
    CONVERSATION_MIN_BESIDE_TWO_PANELS + RIGHT_PANEL_MIN_WIDTH + BOT_THREADS_PANEL_MIN_WIDTH
  );
}

export interface StageColumnsBeside {
  /** The project's conversation, to the left of its routed thread. */
  readonly projectChat: boolean;
  readonly threadsPanel: boolean;
  readonly rightPanel: boolean;
}

/** Whether the row also seats the thread details, with the columns already open at their
    minimums (fork-details-side-panel). */
export function stageFitsDetailsPanel(rowWidth: number, beside: StageColumnsBeside): boolean {
  return (
    rowWidth >=
    CONVERSATION_MIN_BESIDE_TWO_PANELS +
      DETAILS_PANEL_MIN_WIDTH +
      (beside.projectChat ? PROJECT_CHAT_MIN_WIDTH : 0) +
      (beside.threadsPanel ? BOT_THREADS_PANEL_MIN_WIDTH : 0) +
      (beside.rightPanel ? RIGHT_PANEL_MIN_WIDTH : 0)
  );
}

/** The width a panel's cap is measured against, the sizing hook keeping `siblingMinWidth` of it
    for the conversation: the whole row alone, and beside the other panel, the row less that panel
    and the rest of the conversation's larger minimum. */
export function inlinePanelRoom(input: {
  readonly rowWidth: number;
  readonly otherPanelsWidth: number;
  readonly siblingMinWidth: number;
}): number {
  if (input.otherPanelsWidth <= 0) return input.rowWidth;
  return (
    input.rowWidth -
    input.otherPanelsWidth -
    (CONVERSATION_MIN_BESIDE_TWO_PANELS - input.siblingMinWidth)
  );
}

/** The combined width of the row's inline panels other than `host`. Counted at `"minimum"` for
    the Threads panel, which keeps its width while the right panel beside it yields: counting both
    at their current widths lets the wider right panel squeeze the list to its floor. The thread
    details count the right panel that way too, or the two trade the same pixels forever. The left
    panel takes priority, so other panels always count its full width. */
export function otherInlinePanelsWidth(
  row: HTMLElement,
  host: HTMLElement,
  count: "current" | "minimum" = "current",
): number {
  const forDetails =
    count === "current" && host.querySelector("[data-fork-details-panel-header]") !== null;
  // The project's chat, or the thread's column while that chat is away.
  const forProjectChat =
    count === "minimum" &&
    (host.dataset.previewPanelSide === "left" || host.dataset.chatColumn !== undefined);
  let width = 0;
  let detailsWidth = 0;
  for (const child of row.children) {
    if (
      child !== host &&
      child instanceof HTMLElement &&
      (child.dataset.previewPanelMode === "inline" || child.dataset.previewPanelSide === "left")
    ) {
      const isThreads = child.querySelector("[data-fork-bot-threads-header]") !== null;
      const isDetails = child.querySelector("[data-fork-details-panel-header]") !== null;
      const childWidth =
        // A list filling the remaining space must yield to the file panel's divider.
        (count === "minimum" ||
          (forDetails && !isThreads) ||
          child.dataset.previewPanelFill !== undefined) &&
        child.dataset.previewPanelSide !== "left"
          ? Math.min(
              child.offsetWidth,
              isThreads
                ? BOT_THREADS_PANEL_MIN_WIDTH
                : isDetails
                  ? DETAILS_PANEL_MIN_WIDTH
                  : RIGHT_PANEL_MIN_WIDTH,
            )
          : child.offsetWidth;
      width += childWidth;
      if (isDetails) detailsWidth = childWidth;
    }
  }
  // Where the row cannot seat both, the details give way (stageFitsDetailsPanel), not that chat.
  const seatsBoth =
    !forProjectChat ||
    row.clientWidth - width >= PROJECT_CHAT_MIN_WIDTH + CONVERSATION_MIN_BESIDE_TWO_PANELS;
  return seatsBoth ? width : width - detailsWidth;
}

/** The conversation column, which gives way whenever the other panel opens or resizes. */
export function stageChatColumn(row: HTMLElement): HTMLElement | null {
  return row.querySelector<HTMLElement>(":scope > [data-chat-column]");
}

/** The stage row a control or panel sits in, when it sits in one (a sheet is portalled out). */
export function stageRowOf(element: Element | null): HTMLElement | null {
  return element?.closest<HTMLElement>("[data-fork-workspace-root]") ?? null;
}
