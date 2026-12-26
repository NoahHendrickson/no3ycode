/**
 * The jump shortcut a sidebar row shows while the jump modifier is held — see
 * `.fork/customizations.yaml#sidebar-v2-card-rows`.
 *
 * Always in flow, never floated over the row: its marks and second line would run under it. A
 * thread card gives it the status mark's column, a Projects card the mark's place in the title
 * line, and a slim row its time slot.
 */
import { cn } from "~/lib/utils";

import { SIDEBAR_V2_TRAILING_OFFSET } from "./sidebarV2TrailingColumn";

/** Upstream's `JumpHintBadge` as plain text in the second line's type, without its `Kbd` pill. */
export function SidebarV2JumpHint(props: { readonly label: string }) {
  return (
    <kbd
      aria-hidden
      data-jump-hint
      className="pointer-events-none shrink-0 whitespace-nowrap font-sans text-sidebar-label tabular-nums text-muted-foreground"
    >
      {props.label}
    </kbd>
  );
}

/** Upstream's `JUMP_HINT_SLOT_CLASS_NAME`, but faded: its `invisible` drops focus from a focused
    action, upstream's rows included. */
export const SIDEBAR_V2_JUMP_HINT_SLOT_CLASS =
  "grid justify-items-end [&>*]:col-start-1 [&>*]:row-start-1 [&>:not([data-jump-hint])]:pointer-events-none [&>:not([data-jump-hint])]:opacity-0 [&>:not([data-jump-hint])]:transition-none";

/** What a thread card's parts take on beside the hint's column. A row, because a label wider than
    the mark's room (Ctrl+1) has to push the lines rather than cover them. */
export const THREAD_CARD_JUMP_HINT = {
  surface: "flex items-center",
  lines: "min-w-0 flex-1 pe-0",
} as const;

/** A thread card's hint, centred on the card where its status mark was. */
export function SidebarV2JumpHintColumn(props: { readonly label: string }) {
  return (
    <span
      className={cn(
        "relative z-10 flex shrink-0 justify-center",
        SIDEBAR_V2_TRAILING_OFFSET.threadCardHint,
      )}
    >
      <SidebarV2JumpHint label={props.label} />
    </span>
  );
}
