/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * A sprint's or coordinator's thread card's time slot — see `.fork/customizations.yaml#fork-sprints`.
 * Hovered, the time gives way to the sidebar row's own actions: its rules (threadRowActions), its
 * cell (ThreadRowActionCell) and its handlers (sidebarActionsBridge).
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { canSnooze, effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { type MouseEvent, useState } from "react";

import { resolveThreadListSection } from "@t3tools/client-runtime/state/thread-list";
import { useSnoozeWakeClock } from "~/components/Sidebar.logic";
import type { SnoozePreset } from "~/components/Sidebar.snooze";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { useServerConfigs } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";

import { ProjectThreadSettings } from "../sprints/ProjectThreadSettings";
import { AlarmClockOffIcon, Undo2Icon } from "../icons/lucide-hugeicons";
import { sidebarThreadActions } from "../sidebarActionsBridge";
import { SidebarV2IconButton } from "../SidebarV2IconButton";
import { ThreadRowActionCell, ThreadRowPinnedMark } from "../ThreadRowActionCell";
import {
  hasThreadRowHoverActions,
  resolveThreadRowActions,
  type ThreadRowActions,
  threadRowVariantAction,
} from "../threadRowActions";
import { useSnoozeGateNow } from "../useSnoozeGateNow";

type BotThreadRowAction = Exclude<keyof ThreadRowActions, "snooze">;

/** The live card's slot: the sidebar row's rules for `thread`, run through its handlers. */
export function BotThreadRowTrailing(props: {
  readonly thread: EnvironmentThreadShell;
  readonly time: string;
}) {
  const { thread } = props;
  const ref = scopeThreadRef(thread.environmentId, thread.id);
  const canOperate = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const capabilities = useServerConfigs().get(thread.environmentId)?.environment.capabilities;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  // The sidebar's two clocks: its sections flip at a snooze's wake, its snooze gate when a queued
  // turn's grace ends.
  const wakeClockMs = useSnoozeWakeClock([thread]);
  const snoozeGateNow = useSnoozeGateNow(thread);
  const settlementSupported = capabilities?.threadSettlement === true;
  const snoozeSupported = capabilities?.threadSnooze === true;
  const isPinned = thread.pinnedAt != null;
  const section = resolveThreadListSection({
    snoozed: effectiveSnoozed(thread, { now: new Date(wakeClockMs).toISOString() }),
    settled: thread.settledOverride === "settled",
    pinned: isPinned,
  });
  return (
    <>
      <ProjectThreadSettings thread={thread} row />
      <BotThreadRowTrailingView
        time={props.time}
        pinned={isPinned}
        actions={resolveThreadRowActions({
          variantAction: threadRowVariantAction(section),
          canOperate,
          settlementSupported,
          snoozeSupported,
          pinningSupported: capabilities?.threadPinning === true,
          isPinned,
          canSnoozeNow: canSnooze(thread, { now: snoozeGateNow }),
        })}
        environmentId={thread.environmentId}
        timestampFormat={timestampFormat}
        onAction={(action) => sidebarThreadActions()?.[action](ref)}
        onSnooze={(preset) => sidebarThreadActions()?.snooze(ref, preset)}
      />
    </>
  );
}

/** @public — the slot as drawn, from plain props (Storybook draws it in the sprint card): the
    pinned glyph, then the time, which hover swaps for the actions. */
export function BotThreadRowTrailingView(props: {
  readonly layout?: "bot-card" | "sidebar-row";
  readonly time?: string;
  readonly pinned: boolean;
  readonly actions: ThreadRowActions;
  readonly environmentId: EnvironmentId;
  readonly timestampFormat: TimestampFormat;
  readonly onAction: (action: BotThreadRowAction) => void;
  readonly onSnooze: (preset: Pick<SnoozePreset, "snoozedUntil">) => void;
}) {
  const { actions } = props;
  const sidebar = props.layout === "sidebar-row";
  const [snoozeMenuOpenRaw, setSnoozeMenuOpen] = useState(false);
  // Closing here, not just masking, keeps the menu from reopening when snooze returns.
  if (snoozeMenuOpenRaw && !actions.snooze) setSnoozeMenuOpen(false);
  const snoozeMenuOpen = snoozeMenuOpenRaw && actions.snooze;
  const hoverActions = hasThreadRowHoverActions(actions);
  // The card's own click must not also open the thread.
  const only = (action: BotThreadRowAction) => (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    props.onAction(action);
  };
  const pin = props.pinned ? (
    <ThreadRowPinnedMark onUnpin={actions.unpin ? only("unpin") : null} />
  ) : null;
  return (
    <>
      {sidebar ? null : pin}
      <span className="group/bot-row-trailing flex shrink-0 items-center">
        {sidebar ? null : (
          <span
            className={cn(
              "shrink-0 text-sidebar-label text-muted-foreground tabular-nums",
              hoverActions &&
                "group-any-hover/bot-row:hidden group-focus-within/bot-row-trailing:hidden",
              snoozeMenuOpen && "hidden",
            )}
          >
            {props.time}
          </span>
        )}
        {hoverActions ? (
          <ThreadRowActionCell
            reveal={sidebar ? "v2-row" : "bot-row"}
            data-fork-thread-card-actions={sidebar ? "" : undefined}
            className={
              sidebar
                ? cn("-my-1", props.pinned && "group-any-hover/v2-row:me-1.5 focus-within:me-1.5")
                : undefined
            }
            open={snoozeMenuOpen}
            onPin={actions.pin ? only("pin") : null}
            snooze={
              actions.snooze
                ? {
                    open: snoozeMenuOpen,
                    onOpenChange: setSnoozeMenuOpen,
                    onSnooze: props.onSnooze,
                    timestampFormat: props.timestampFormat,
                    environmentId: props.environmentId,
                  }
                : null
            }
            onSettle={actions.settle ? only("settle") : null}
          >
            {actions.unsettle ? (
              <SidebarV2IconButton aria-label="Un-settle thread" onClick={only("unsettle")}>
                <Undo2Icon className="mb-px size-3.5" />
              </SidebarV2IconButton>
            ) : null}
            {actions.wake ? (
              <SidebarV2IconButton aria-label="Wake thread now" onClick={only("wake")}>
                <AlarmClockOffIcon className="mb-px size-3" />
              </SidebarV2IconButton>
            ) : null}
          </ThreadRowActionCell>
        ) : null}
      </span>
      {sidebar ? pin : null}
    </>
  );
}
