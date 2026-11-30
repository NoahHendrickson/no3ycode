/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * A bot panel card's row actions — see `.fork/customizations.yaml#fork-sprints`. The
 * sidebar's own, gated as its rows gate them and run through its handlers (sidebarActionsBridge):
 * pin, snooze and settle on a card, un-settle on a settled thread, wake on a snoozed one, and the
 * filled pin that unpins.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { canSnooze, effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { AuthOrchestrationOperateScope, type EnvironmentId } from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import type { MouseEvent } from "react";

import { resolveSidebarThreadSection } from "~/components/Sidebar.logic";
import type { SnoozePreset } from "~/components/Sidebar.snooze";
import { useClientSettings } from "~/hooks/useSettings";
import { useServerConfigs } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";

import { AlarmClockOffIcon, CheckIcon, PinIcon, Undo2Icon } from "../icons/lucide-hugeicons";
import { runSidebarThreadAction } from "../sidebarActionsBridge";
import { SnoozeMenuButton } from "../SidebarSnoozeMenuButton";
import { SidebarV2IconButton } from "../SidebarV2IconButton";
import { SIDEBAR_V2_TITLE_GLYPH_CLASS } from "../sidebarV2TrailingColumn";

/** What a card offers, null where the sidebar's row would not offer it. */
export interface BotThreadRowActions {
  /** Pinned: the filled pin, at rest. It unpins where the owner may. */
  readonly pinned: { readonly onUnpin: (() => void) | null } | null;
  readonly onPin: (() => void) | null;
  readonly snooze: {
    readonly onSnooze: (preset: Pick<SnoozePreset, "snoozedUntil">) => void;
    readonly environmentId: EnvironmentId;
    readonly timestampFormat: TimestampFormat;
  } | null;
  readonly onSettle: (() => void) | null;
  readonly onUnsettle: (() => void) | null;
  readonly onWake: (() => void) | null;
}

/** Whether a card has any action to show on hover. */
export function botThreadRowHasHoverActions(actions: BotThreadRowActions): boolean {
  return (
    actions.onPin !== null ||
    actions.snooze !== null ||
    actions.onSettle !== null ||
    actions.onUnsettle !== null ||
    actions.onWake !== null
  );
}

/** The sidebar row's actions for `thread`: its section (snoozed, settled, or a card) picks them,
    and its environment's capabilities and the owner's rights gate each. `now` is the panel's
    minute clock, so a snooze or a queued turn's hold ends within a minute. */
export function useBotThreadRowActions(
  thread: EnvironmentThreadShell,
  now: string,
): BotThreadRowActions {
  const ref = scopeThreadRef(thread.environmentId, thread.id);
  const canOperate = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const capabilities = useServerConfigs().get(thread.environmentId)?.environment.capabilities;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const settlement = canOperate && capabilities?.threadSettlement === true;
  const snooze = canOperate && capabilities?.threadSnooze === true;
  const pinning = canOperate && capabilities?.threadPinning === true;
  const section = resolveSidebarThreadSection({
    snoozed: capabilities?.threadSnooze === true && effectiveSnoozed(thread, { now }),
    settled: capabilities?.threadSettlement === true && thread.settledOverride === "settled",
    pinned: thread.pinnedAt != null,
  });
  const card = section === "active" || section === "pinned";
  return {
    pinned:
      thread.pinnedAt == null
        ? null
        : { onUnpin: pinning ? () => runSidebarThreadAction("unpin", ref) : null },
    onPin:
      card && pinning && thread.pinnedAt == null ? () => runSidebarThreadAction("pin", ref) : null,
    snooze:
      card && snooze && canSnooze(thread, { now })
        ? {
            onSnooze: (preset) => runSidebarThreadAction("snooze", ref, preset),
            environmentId: thread.environmentId,
            timestampFormat,
          }
        : null,
    onSettle: card && settlement ? () => runSidebarThreadAction("settle", ref) : null,
    onUnsettle:
      section === "settled" && settlement ? () => runSidebarThreadAction("unsettle", ref) : null,
    onWake: section === "snoozed" && snooze ? () => runSidebarThreadAction("unsnooze", ref) : null,
  };
}

/** The card's own click must not also open the thread. */
function only(run: () => void) {
  return (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    run();
  };
}

/** The pinned glyph, as the sidebar draws it on a pinned card: the pin you see is the pin you
    click, held to its 12px footprint, and no tap target where nothing hovers. */
export function BotThreadRowPin(props: { readonly pinned: BotThreadRowActions["pinned"] }) {
  if (props.pinned === null) return null;
  const glyph = <PinIcon weight="fill" className={SIDEBAR_V2_TITLE_GLYPH_CLASS} />;
  if (props.pinned.onUnpin === null) {
    return (
      <span role="img" aria-label="Pinned" className="inline-flex shrink-0">
        {glyph}
      </span>
    );
  }
  return (
    <SidebarV2IconButton
      aria-label="Unpin thread"
      onClick={only(props.pinned.onUnpin)}
      className="-m-1.5 [@media(any-hover:none)]:pointer-events-none"
    >
      {glyph}
    </SidebarV2IconButton>
  );
}

/** The hover actions, in the sidebar card's order (pin, snooze, settle), or a settled thread's
    un-settle, or a snoozed one's wake. */
export function BotThreadRowActionButtons(props: {
  readonly actions: BotThreadRowActions;
  readonly snoozeMenuOpen: boolean;
  readonly onSnoozeMenuOpenChange: (open: boolean) => void;
}) {
  const { actions } = props;
  return (
    <>
      {actions.onPin === null ? null : (
        <SidebarV2IconButton aria-label="Pin thread" onClick={only(actions.onPin)}>
          <PinIcon weight="stroke" className="size-3" />
        </SidebarV2IconButton>
      )}
      {actions.snooze === null ? null : (
        <SnoozeMenuButton
          open={props.snoozeMenuOpen}
          onOpenChange={props.onSnoozeMenuOpenChange}
          onSnooze={actions.snooze.onSnooze}
          timestampFormat={actions.snooze.timestampFormat}
          environmentId={actions.snooze.environmentId}
        />
      )}
      {actions.onSettle === null ? null : (
        <SidebarV2IconButton aria-label="Settle thread" onClick={only(actions.onSettle)}>
          <CheckIcon className="size-3" />
        </SidebarV2IconButton>
      )}
      {actions.onUnsettle === null ? null : (
        <SidebarV2IconButton aria-label="Un-settle thread" onClick={only(actions.onUnsettle)}>
          <Undo2Icon className="mb-px size-3.5" />
        </SidebarV2IconButton>
      )}
      {actions.onWake === null ? null : (
        <SidebarV2IconButton aria-label="Wake thread now" onClick={only(actions.onWake)}>
          <AlarmClockOffIcon className="mb-px size-3" />
        </SidebarV2IconButton>
      )}
    </>
  );
}
