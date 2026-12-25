import { useGT } from "gt-react";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import {
  useLayoutEffect,
  useState,
  type MouseEventHandler,
  type ReactNode,
  type RefObject,
} from "react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { ScrollArea } from "../ui/scroll-area";
import { cn } from "../../lib/utils";
import { Popover, PopoverPopup, PopoverCreateHandle } from "../ui/popover";
import { selectThreadPanelOpen, useRightPanelStore } from "../../rightPanelStore";
import { useChatCanvas } from "./ChatCanvasContext";
import {
  THREAD_DETAILS_CARD_GAP,
  resolveThreadDetailsCardDensity,
} from "./threadDetailsCardLayout";
import { observeResize } from "../../lib/observeResize";
import { requestWorkspaceFocus } from "../../lib/workspaceFocus";
/* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
import { createPortal } from "react-dom";
import type { DragEvent } from "react";
import { makeStrayFileDropGuardHandlers } from "../../custom/chatFileDrop";
/* fork:end fork-details-side-panel */
import { useOwnerWindow } from "../../lib/ownerWindow";

/* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
// The docked rows are the chat's React children, so its file drop target would hear their drags.
// Refused as well as stopped: a stopped drop never reaches the window's own guard, and the
// browser would open the file over the app.
const strayFileDrop = makeStrayFileDropGuardHandlers();
const refuseFileDrag = (event: DragEvent) => {
  if (event.type === "drop") strayFileDrop.onDrop(event);
  else if (event.type === "dragover") strayFileDrop.onDragOver(event);
  event.stopPropagation();
};
/* fork:end fork-details-side-panel */

// Environment and workspace stay visible at compact density so they remain reachable by scrolling
// without pushing previously compact cards into essential density.
function compactRetainedWorkspaceHeight(element: HTMLElement) {
  const ignoredUnits = new Set<HTMLElement>();
  let total = 0;
  for (const block of element.querySelectorAll<HTMLElement>(
    "[data-thread-details-block-id='environment'], [data-thread-details-block-id='workspace']",
  )) {
    const unit = block.closest<HTMLElement>("[data-thread-details-unit]");
    if (unit && ignoredUnits.has(unit)) continue;
    const hasOtherVisibleBlock =
      unit !== null &&
      Array.from(unit.querySelectorAll<HTMLElement>("[data-thread-details-block-id]")).some(
        (candidate) =>
          candidate.dataset.threadDetailsBlockId !== "environment" &&
          candidate.dataset.threadDetailsBlockId !== "workspace" &&
          candidate.offsetHeight > 0,
      );
    if (unit && !hasOtherVisibleBlock) {
      ignoredUnits.add(unit);
      total += unit.offsetHeight;
    } else {
      total += block.offsetHeight;
    }
  }
  return total;
}

export function ThreadDetailsCard({
  threadRef,
  anchor,
  handle,
  contentKey,
  onContextMenu,
  children,
  /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
  forkGlassPopup = false,
  /* fork:end fork-popup-surface */
  /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
  forkDocked,
  forkDockBody,
  /* fork:end fork-details-side-panel */
}: {
  threadRef: ScopedThreadRef;
  anchor: RefObject<Element | null>;
  handle: ReturnType<typeof PopoverCreateHandle>;
  /** Changes when the set of rendered items changes, so cached heights are measured again. */
  contentKey: string;
  onContextMenu?: MouseEventHandler<HTMLDivElement>;
  children: (density: "full" | "compact" | "essential") => ReactNode;
  /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
  /** Stamps the portaled popover wrapper so the Glass popup recipe and cutout
   * reach the card without a document-wide :has(). Off on a new agent's draft. */
  forkGlassPopup?: boolean;
  /* fork:end fork-popup-surface */
  /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
  /** The stage has room for the details' own column, so they are not a popover. */
  forkDocked: boolean;
  /** That column's body while it is mounted, its closing slide included. */
  forkDockBody: HTMLElement | null;
  /* fork:end fork-details-side-panel */
}) {
  const gt = useGT();
  const ownerDocument = useOwnerWindow().document;
  const detailsArea = workspaceAreaProps("details", 3, gt`Thread details`);
  const canvas = useChatCanvas();
  /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel
     Upstream places an inline card on the canvas here. The fork's inline details are the stage
     column ChatView opens (ThreadDetailsDock), so this draws the popover alone. */
  const mode = forkDocked ? "inline" : "popover";
  /* fork:end fork-details-side-panel */
  const topInset = canvas?.detailsCardTopInset ?? 0;
  const popoverOpen = useRightPanelStore((state) =>
    selectThreadPanelOpen(state.threadPanelVisibilityByThreadKey, threadRef, "popover"),
  );
  /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
  const measurementKey = `${threadRef.environmentId}:${threadRef.threadId}:${contentKey}`;
  /* fork:end fork-details-side-panel */
  const [measurements, setMeasurements] = useState({
    key: measurementKey,
    heights: { full: 0, compact: 0 },
  });
  const contentHeights =
    measurements.key === measurementKey ? measurements.heights : { full: 0, compact: 0 };
  /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
  const height = Math.max(0, (canvas?.container.height ?? 0) - 52);
  /* fork:end fork-details-side-panel */
  const density = resolveThreadDetailsCardDensity(height, contentHeights);
  /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
  // The mode follows the stage's width, so no write site sees the
  // card leave popover mode. A flag left set would reopen the popover unasked
  // when the card returns to popover mode, so an open popover moves to inline.
  /* fork:end fork-details-side-panel */
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves the open flag in the right panel store from popover to inline when the derived mode turns inline
  useLayoutEffect(() => {
    if (mode !== "inline" || !popoverOpen) return;
    const panels = useRightPanelStore.getState();
    panels.setThreadPanelOpen(threadRef, "popover", false);
    panels.setThreadPanelOpen(threadRef, "inline", true);
  }, [mode, popoverOpen, threadRef]);
  const [contentElement, setContentElement] = useState<HTMLDivElement | null>(null);
  // Re-measures when the density or measurement key changes, so each density's
  // height is measured once it renders.
  /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the card's DOM height via ResizeObserver
  useLayoutEffect(() => {
    const element = contentElement;
    if (!element || density === "essential") return;
    const measure = () => {
      const frame = element.closest<HTMLElement>("[data-thread-details-card]");
      const next = element.offsetHeight + (frame ? frame.offsetHeight - frame.clientHeight : 0);
      // PR and issue lists, servers, repositories, tasks, lineage, side chats and automations scroll as they grow.
      // Counting them toward density would hide the section and workspace controls when the user asks to see more.
      const lists = element.querySelectorAll<HTMLElement>(
        "[data-thread-relationships-panel], [data-thread-side-chats-panel], [data-thread-details-pr-list], [data-thread-details-issue-list], [data-thread-automations-panel], [data-thread-details-server-overflow], [data-thread-details-repository-overflow], [data-thread-details-task-list]",
      );
      const fittingHeight = Math.max(
        0,
        next -
          Array.from(lists).reduce((sum, list) => sum + list.offsetHeight, 0) -
          (density === "compact" ? compactRetainedWorkspaceHeight(element) : 0),
      );
      setMeasurements((current) => {
        const heights = current.key === measurementKey ? current.heights : { full: 0, compact: 0 };
        return current.key === measurementKey && heights[density] === fittingHeight
          ? current
          : { key: measurementKey, heights: { ...heights, [density]: fittingHeight } };
      });
    };
    measure();
    return observeResize(element, measure);
  }, [contentElement, density, measurementKey]);
  /* fork:end fork-details-side-panel */
  const card = (
    <div
      /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
      className={cn(
        "dropdown-glass isolate contain-paint grid grid-rows-[minmax(0,1fr)] overflow-hidden rounded-2xl",
        "max-h-[min(calc(100dvh-6.5rem),calc(var(--available-height,100dvh)-1rem))]",
      )}
      /* fork:end fork-details-side-panel */
      onContextMenu={onContextMenu}
      data-thread-details-card
    >
      <ScrollArea scrollFade className="min-h-0">
        <div ref={setContentElement}>{children(density)}</div>
      </ScrollArea>
    </div>
  );
  return (
    <Popover
      handle={handle}
      open={mode === "popover" && popoverOpen}
      onOpenChange={(open, details) => {
        // Escape during a block drag cancels the drag, which listens on the document.
        if (
          !open &&
          details.reason === "escape-key" &&
          details.event.target instanceof Element &&
          details.event.target.closest("[aria-roledescription='sortable'][aria-pressed='true']")
        ) {
          details.cancel();
          details.allowPropagation();
          return;
        }
        const target =
          details.reason === "focus-out"
            ? (details.event as FocusEvent).relatedTarget
            : details.reason === "outside-press"
              ? details.event.target
              : null;
        if (!open && target instanceof Element && target.closest("[data-thread-find-bar]")) {
          details.cancel();
          return;
        }
        useRightPanelStore.getState().setThreadPanelOpen(threadRef, "popover", open);
      }}
    >
      {/* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */}
      {forkDockBody
        ? createPortal(
            <div
              className="flex-1"
              onContextMenu={onContextMenu}
              onDragEnter={refuseFileDrag}
              onDragOver={refuseFileDrag}
              onDragLeave={refuseFileDrag}
              onDrop={refuseFileDrag}
            >
              {children("full")}
            </div>,
            forkDockBody,
          )
        : null}
      {/* fork:end fork-details-side-panel */}
      {/* Rendered in both modes: base-ui keeps a popup that unmounts mid-open
          mounted, because its exit animation never finishes. Staying in the tree
          lets it close cleanly when the details move into their column. */}
      <PopoverPopup
        {...(mode === "popover" ? detailsArea : {})}
        role="dialog"
        data-workspace-focus-key={`details:${threadRef.environmentId}:${threadRef.threadId}`}
        initialFocus={() => {
          requestWorkspaceFocus({ area: "details" }, ownerDocument);
          return false;
        }}
        anchor={anchor}
        align="end"
        // Account for the find panel's 8px card padding.
        alignOffset={THREAD_DETAILS_CARD_GAP - 8}
        collisionAvoidance={{ side: "shift", align: "shift", fallbackAxisSide: "none" }}
        side="bottom"
        sideOffset={topInset}
        variant="panel"
        padding="none"
      >
        {mode === "popover" ? (
          <div
            data-density={density}
            data-thread-details-panel="popover"
            /* fork:begin fork-popup-surface — see .fork/customizations.yaml#fork-popup-surface */
            data-fork-popup={forkGlassPopup || undefined}
            /* fork:end fork-popup-surface */
          >
            {card}
          </div>
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}
