/**
 * The header above each status section — see
 * `.fork/customizations.yaml#sidebar-v2-status-grouping`.
 *
 * A quiet 32px row carrying the section label (1px under the Sidebar font size, regular, on the muted
 * channel) with its filled fold caret right beside it, and the list's trailing
 * controls (the view settings gear) revealed on hover/focus or while
 * its menu is open (`theme.custom.css` carries the reveal rules).
 *
 * The pinned block takes the same header while status grouping is on, and the
 * Working shelf, snoozed shelf and settled tail take it in every grouping, so
 * every group in the list reads the same way. The Sprints
 * section (`SidebarV2ListSection`) takes it too, `section` naming its own label.
 */
import type { ComponentType, ReactNode } from "react";
import { useState } from "react";

import { cn } from "~/lib/utils";

import { SIDEBAR_V2_CARD_ALIGNMENT } from "./sidebarV2CardAlignment";
import { SidebarV2SectionCaret } from "./SidebarV2SectionLabel";
import { SIDEBAR_V2_TRAILING_OFFSET } from "./sidebarV2TrailingColumn";
import {
  SIDEBAR_V2_STATUS_SECTION_LABELS,
  type SidebarV2StatusHeaderKey,
} from "./sidebarV2StatusGrouping";

/** A section outside the status grouping, named by its own label. */
export interface SidebarV2NamedSection {
  readonly label: string;
  readonly testId: string;
  /** Ahead of the label, in its ink. */
  readonly icon?: ComponentType<{ readonly className?: string }> | undefined;
}

/** A header's trailing controls, given the callback that pins them while a menu is open. */
export type SidebarV2SectionTrailing = (onMenuOpenChange: (open: boolean) => void) => ReactNode;

export type SidebarV2SectionMarkReadSlot = (engaged: boolean) => ReactNode;

export function SidebarV2StatusSectionHeader(props: {
  readonly section: SidebarV2StatusHeaderKey | SidebarV2NamedSection;
  readonly isFirst: boolean;
  /** Under a folder's header (`sidebar-v2-project-status-grouping`): a shorter row, closer to its
      cards, whose caret shows only on hover or keyboard focus. It counts as part of the folder's
      section, so hovering it reveals the folder's buttons. */
  readonly nested?: boolean;
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  /** Trailing list controls (the view settings gear), revealed on
      hover/focus or while a menu is open. */
  readonly renderTrailing?: SidebarV2SectionTrailing | undefined;
  /** Mark all as read, ahead of them. `engaged` while the header is hovered or has keyboard focus. */
  readonly renderMarkRead?: SidebarV2SectionMarkReadSlot | undefined;
}) {
  const nested = props.nested === true;
  const [menuOpen, setMenuOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const {
    label,
    testId,
    icon: Icon,
    status,
  } = typeof props.section === "string"
    ? {
        label: SIDEBAR_V2_STATUS_SECTION_LABELS[props.section],
        testId: "sidebar-v2-status-section-toggle",
        icon: undefined,
        status: props.section,
      }
    : { ...props.section, status: undefined };

  return (
    <li
      data-thread-selection-safe
      data-fork-status-section-header=""
      data-fork-project-section={nested ? "" : undefined}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={(event) => setFocused(event.target.matches(":focus-visible"))}
      onBlur={() => setFocused(false)}
      className={cn(
        "group/status-header flex w-full list-none items-center gap-1.5 rounded-(--radius-sidebar-row) hover:bg-sidebar-row-hover",
        nested ? "min-h-6" : "min-h-8",
        SIDEBAR_V2_CARD_ALIGNMENT.cardPad,
        // At the default size the row is 32px (8px above the 16px label), so this 8 on top
        // of the 2px list gap puts 18px from the previous card's bottom edge to the label.
        props.isFirst
          ? "mt-0"
          : nested
            ? SIDEBAR_V2_CARD_ALIGNMENT.nestedStatusHeaderLead
            : SIDEBAR_V2_CARD_ALIGNMENT.statusHeaderLead,
        nested && !props.collapsed
          ? SIDEBAR_V2_CARD_ALIGNMENT.nestedStatusHeaderTrail
          : SIDEBAR_V2_CARD_ALIGNMENT.headerTrail,
      )}
    >
      <button
        type="button"
        onClick={props.onToggleCollapsed}
        aria-expanded={!props.collapsed}
        data-testid={testId}
        data-status={status}
        className="-ms-3 inline-flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 self-stretch ps-3 text-left text-sidebar-label font-normal text-muted-foreground group-hover/status-header:text-sidebar-foreground focus-visible:rounded-(--radius-sidebar-row) focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
      >
        {Icon === undefined ? null : <Icon className="size-4 shrink-0" />}
        <span className="truncate">{label}</span>
        <SidebarV2SectionCaret
          data-fork-status-section-caret=""
          collapsed={props.collapsed}
          className={cn(
            "size-3.5 shrink-0",
            nested &&
              "opacity-0 transition-[rotate,opacity] group-hover/status-header:opacity-100 group-has-focus-visible/status-header:opacity-100 any-pointer-coarse:opacity-100",
          )}
        />
      </button>
      {props.renderTrailing || props.renderMarkRead ? (
        <span
          data-fork-section-actions=""
          data-fork-menu-open={menuOpen ? "" : undefined}
          className={cn(
            // 28px squares, inset 2px inside the header's 32px hover fill, corners concentric with it;
            // 20px in a nested header's 24px.
            "flex shrink-0 items-center [&_button]:rounded-lg [&_button:hover]:bg-foreground/10",
            nested ? "[&_button]:size-5" : "[&_button]:size-7",
            SIDEBAR_V2_TRAILING_OFFSET.headerPlus,
          )}
        >
          {props.renderMarkRead?.(hovered || focused)}
          {props.renderTrailing?.(setMenuOpen)}
        </span>
      ) : null}
    </li>
  );
}
