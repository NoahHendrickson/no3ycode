/**
 * Which actions a thread row offers — the sidebar row's rules, shared with a sprint's and a
 * coordinator's thread cards so the two cannot drift (`.fork/customizations.yaml#fork-sprints`).
 */
import type { SidebarSection } from "~/components/Sidebar.logic";

/** A row's one way onward: cards settle, settled rows un-settle, snoozed rows wake. */
export type ThreadRowVariantAction = "settle" | "unsettle" | "unsnooze";

export function threadRowVariantAction(section: SidebarSection): ThreadRowVariantAction {
  return section === "snoozed" ? "unsnooze" : section === "settled" ? "unsettle" : "settle";
}

export interface ThreadRowActions {
  /** The pinned glyph unpins (pinned threads draw it either way). */
  readonly unpin: boolean;
  readonly pin: boolean;
  readonly snooze: boolean;
  readonly settle: boolean;
  readonly unsettle: boolean;
  readonly wake: boolean;
}

export function resolveThreadRowActions(input: {
  readonly variantAction: ThreadRowVariantAction;
  readonly canOperate: boolean;
  readonly settlementSupported: boolean;
  readonly snoozeSupported: boolean;
  readonly pinningSupported: boolean;
  readonly isPinned: boolean;
  /** `canSnooze` on the row's gate clock. */
  readonly canSnoozeNow: boolean;
}): ThreadRowActions {
  const card = input.variantAction === "settle";
  const canPin = input.canOperate && input.pinningSupported;
  return {
    unpin: input.isPinned && canPin,
    pin: card && canPin && !input.isPinned,
    snooze: card && input.canOperate && input.snoozeSupported && input.canSnoozeNow,
    // Settle and pin write to the thread, so a read-only connection loses them (upstream #9787).
    settle: card && input.canOperate && input.settlementSupported,
    unsettle: input.variantAction === "unsettle" && input.settlementSupported,
    wake: input.variantAction === "unsnooze" && input.snoozeSupported,
  };
}

/** Whether the hover cell has anything to show. */
export function hasThreadRowHoverActions(actions: ThreadRowActions): boolean {
  return actions.pin || actions.snooze || actions.settle || actions.unsettle || actions.wake;
}
