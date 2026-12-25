/**
 * Shared hover card hook for sidebar thread rows (`.fork/customizations.yaml#fork-sidebar-row-hover-card`).
 * Delegates to `useSharedTooltip` with sidebar-row timing, non-interactive popup styling,
 * Inlet's `data-popup-open` mirroring, and nested Base UI tooltip-trigger suppression.
 */
import { type PointerEvent, type ReactNode, useRef } from "react";

import { type SharedTooltipTriggerProps, useSharedTooltip } from "~/components/ui/shared-tooltip";

// Matches ThreadHoverCard.tsx's HOVER_CARD_CLASS_NAME.
const ROW_HOVER_CARD_CLASS_NAME = "max-w-80 text-left whitespace-normal";

// Matches Sidebar.tsx's `<TooltipProvider delay={150} closeDelay={0} timeout={400}>`.
const SIDEBAR_ROW_OPEN_DELAY_MS = 150;

export interface SidebarRowHoverCardTriggerProps extends SharedTooltipTriggerProps {
  readonly onPointerOver: (event: PointerEvent<HTMLElement>) => void;
}

// Mirrors Base UI TooltipTrigger's nested-trigger suppression for child Base UI tooltips
// (Snooze, Woke, Unsent draft, slim-row action); nested SharedTooltipTriggers share the same
// root provider and switch automatically.
function isNestedTooltipTrigger(target: EventTarget | null, row: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  const nested = target.closest("[data-base-ui-tooltip-trigger]");
  return nested !== null && nested !== row && row.contains(nested);
}

/** Trigger handlers for one sidebar thread row; no-op outside `SharedTooltipProvider`. */
export function useSidebarRowHoverCard(
  entry: { readonly render: () => ReactNode; readonly onOpenSplitPair: boolean },
  disabled: boolean,
): SidebarRowHoverCardTriggerProps | null {
  const nestedHoveredRef = useRef<boolean | null>(null);
  const shared = useSharedTooltip(
    {
      render: entry.render,
      contentKey: entry,
      side: "right",
      align: "start",
      sideOffset: 4,
      variant: "glass",
      className: ROW_HOVER_CARD_CLASS_NAME,
      openDelay: SIDEBAR_ROW_OPEN_DELAY_MS,
      closeDelay: 0,
      instant: true,
      forkNub: false,
      mirrorPopupOpen: true,
      popupAttributes: {
        "data-fork-row-hover-card": "",
        "data-fork-on-open-pair": entry.onOpenSplitPair ? "" : undefined,
      },
    },
    !disabled,
  );
  if (shared === null) return null;
  return {
    ...shared,
    onPointerEnter: (event) => {
      if (event.pointerType === "touch" || disabled) return;
      const overNested = isNestedTooltipTrigger(event.target, event.currentTarget);
      nestedHoveredRef.current = overNested;
      if (overNested) return;
      shared.onPointerEnter(event);
    },
    onPointerOver: (event) => {
      if (event.pointerType === "touch" || disabled) return;
      const overNested = isNestedTooltipTrigger(event.target, event.currentTarget);
      if (nestedHoveredRef.current === null || overNested === nestedHoveredRef.current) return;
      nestedHoveredRef.current = overNested;
      if (overNested) shared.onPointerLeave(event);
      else shared.onPointerEnter(event);
    },
    onPointerLeave: (event) => {
      nestedHoveredRef.current = null;
      shared.onPointerLeave(event);
    },
    onFocus: (event) => {
      if (event.target !== event.currentTarget) return;
      // A closing rename field hands focus to its row; the card would open over the conversation.
      if (
        event.relatedTarget instanceof HTMLInputElement &&
        event.currentTarget.contains(event.relatedTarget)
      )
        return;
      shared.onFocus(event);
    },
  };
}
