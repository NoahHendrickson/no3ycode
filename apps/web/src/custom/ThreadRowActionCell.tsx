/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * A thread row's hover actions and its pinned glyph, as the sidebar's card draws them and a
 * sprint's thread card draws them too — see
 * `.fork/customizations.yaml#sidebar-v2-row-action-hit-area` and `#fork-sprints`.
 */
import type {
  ComponentProps,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";

import { cn } from "~/lib/utils";

import { CheckIcon, PinIcon } from "./icons/lucide-hugeicons";
import { SnoozeMenuButton } from "./SidebarSnoozeMenuButton";
import { SidebarV2IconButton } from "./SidebarV2IconButton";
import { SIDEBAR_V2_TITLE_GLYPH_CLASS } from "./sidebarV2TrailingColumn";

const FOCUS_REVEAL =
  "focus-within:w-auto focus-within:overflow-visible focus-within:opacity-100" as const;

/** Which row's hover reveals the cell. Each is a literal so Tailwind sees its classes. */
const HOVER_REVEAL = {
  // The sidebar card (group/v2-row).
  "v2-row": "group-any-hover/v2-row:w-auto group-any-hover/v2-row:opacity-100",
  // A bot panel's card (group/bot-row), in its time's slot: open, -me-1.5 ends the last glyph
  // where the time ended.
  "bot-row":
    "group-any-hover/bot-row:-me-1.5 group-any-hover/bot-row:w-auto group-any-hover/bot-row:opacity-100",
} as const;

/** At rest the zero-width cell takes back its row's gap-1.5, and gives it out again as it reveals. */
const COLLAPSED_GAP = "-ms-1.5 focus-within:ms-0";
const HOVER_GAP = {
  "v2-row": "group-any-hover/v2-row:ms-0",
  "bot-row": "group-any-hover/bot-row:ms-0",
} as const;

/** The hover actions: pin, snooze, settle, then `children`. */
export function ThreadRowActionCell({
  reveal,
  collapsesGap = false,
  open,
  held = false,
  onPin,
  snooze,
  onSettle,
  onSettlePointerDown,
  className,
  children,
  ...rest
}: Omit<ComponentProps<"span">, "children"> & {
  readonly reveal: keyof typeof HOVER_REVEAL;
  /** Marks sit on both sides of the cell, so at rest it must not double the gap between them. */
  readonly collapsesGap?: boolean;
  /** Held out while a menu inside it is open. */
  readonly open: boolean;
  /** Hover leaves the cell collapsed, for a row whose room something else has taken. */
  readonly held?: boolean;
  readonly onPin: ((event: ReactMouseEvent) => void) | null;
  readonly snooze: ComponentProps<typeof SnoozeMenuButton> | null;
  readonly onSettle: ((event: ReactMouseEvent) => void) | null;
  readonly onSettlePointerDown?: (event: ReactPointerEvent) => void;
  readonly children?: ReactNode;
}) {
  return (
    <span
      {...rest}
      className={cn(
        // Zero-width at rest so the title runs the full width until the actions actually show.
        // focus-within:overflow-visible because the clip that collapses it would cut the focus
        // ring off the one control a keyboard user is on.
        "flex h-6 w-0 shrink-0 items-center gap-0.5 overflow-hidden opacity-0 transition-opacity",
        FOCUS_REVEAL,
        // -my-1 keeps the 24px targets from growing a bot card's title line.
        reveal === "bot-row" && "-my-1 focus-within:-me-1.5",
        !held && HOVER_REVEAL[reveal],
        collapsesGap && COLLAPSED_GAP,
        collapsesGap && !held && HOVER_GAP[reveal],
        className,
        open && "w-auto opacity-100",
        open && collapsesGap && "ms-0",
        open && reveal === "bot-row" && "-me-1.5",
      )}
    >
      {/* Pin leads the cell, ahead of snooze. A pinned row unpins from its glyph instead. */}
      {onPin === null ? null : (
        <SidebarV2IconButton aria-label="Pin thread" onClick={onPin}>
          <PinIcon weight="stroke" className="size-3" />
        </SidebarV2IconButton>
      )}
      {snooze === null ? null : <SnoozeMenuButton {...snooze} />}
      {onSettle === null ? null : (
        <SidebarV2IconButton
          aria-label="Settle thread"
          onClick={onSettle}
          onPointerDown={onSettlePointerDown}
        >
          {/* Icon-only: at 282px the "Settle" text pushed the actions over the title. */}
          <CheckIcon className="size-3" />
        </SidebarV2IconButton>
      )}
      {children}
    </span>
  );
}

/** A pinned row's glyph: the pin you see is the pin you click, held to its 12px footprint. Without
    pinning rights it is a passive mark. With no hovering pointer it takes no taps: its 44px coarse
    target would cover the title, so a tap meant to open the thread unpinned it. */
export function ThreadRowPinnedMark(props: {
  readonly onUnpin: ((event: ReactMouseEvent) => void) | null;
}) {
  const glyph = <PinIcon weight="fill" className={SIDEBAR_V2_TITLE_GLYPH_CLASS} />;
  if (props.onUnpin === null) {
    return (
      <span role="img" aria-label="Pinned" className="inline-flex shrink-0">
        {glyph}
      </span>
    );
  }
  return (
    <SidebarV2IconButton
      aria-label="Unpin thread"
      onClick={props.onUnpin}
      className="-m-1.5 [@media(any-hover:none)]:pointer-events-none"
    >
      {glyph}
    </SidebarV2IconButton>
  );
}
