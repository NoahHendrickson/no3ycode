/**
 * The selected provider's session quota (or, without a session limit, Claude's weekly one or a
 * Codex plan's only window) as a ring in the composer's control row, opening every provider's
 * limits as a menu. See
 * `.fork/customizations.yaml#fork-composer-usage-limits`.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ServerProvider, ServerProviderUsageWindow } from "@t3tools/contracts";
import { remainingPercent, usageLimitDisplayPercent } from "@t3tools/shared/usageLimits";
import { useGT } from "gt-react";
import { memo, useState } from "react";

import { UsageLimitsPooled } from "~/components/usage/UsageLimitsPooled";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { useClientSettings } from "~/hooks/useSettings";
import { environmentPresentations } from "~/state/presentation";
import { UsageCircleMeter, UsageShowUsedContext } from "./UsageMeter";

/**
 * The ring's window: the session one, else Claude's account-wide weekly (plans with no 5-hour
 * limit), else a Codex plan's single slot (Pro Lite reports only its weekly, as `primary`).
 */
export function composerRingWindow(
  provider: ServerProvider | null | undefined,
): ServerProviderUsageWindow | undefined {
  const windows = provider?.usageLimits?.windows ?? [];
  const session = windows.find((window) => window.kind === "session");
  if (session) return session;
  switch (provider?.driver) {
    case "claudeAgent":
      return windows.find((window) => window.id === "seven_day");
    case "codex": {
      const slots = windows.filter(
        (window) => window.id === "primary" || window.id === "secondary",
      );
      return slots.length === 1 ? slots[0] : undefined;
    }
    default:
      return undefined;
  }
}

/** The composer's usage ring, or nothing while the footer is compact. */
export function composerUsageReadout(props: {
  readonly provider: ServerProvider | null | undefined;
  readonly enabled: boolean;
}) {
  const ring = props.enabled ? composerRingWindow(props.provider) : undefined;
  return ring ? <ComposerUsageLimitsReadout ring={ring} /> : null;
}

const ComposerUsageLimitsReadout = memo(function ComposerUsageLimitsReadout(props: {
  readonly ring: ServerProviderUsageWindow;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  // The menu's clock advances on open rather than ticking while it shows.
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  const { ring } = props;
  const remaining = remainingPercent(ring);
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) setOpenedAt(Date.now());
      }}
    >
      <PopoverTrigger
        data-fork-composer-usage-limits="true"
        // Inlet hangs the menu from this button (theme.custom.inlet-menus.css).
        data-fork-tab-trigger=""
        aria-label={
          showUsed
            ? gt`${{ label: ring.label }} limit: ${{ used: usageLimitDisplayPercent(remaining, true) }}% used. Show usage limits`
            : gt`${{ label: ring.label }} limit: ${{ remaining }}% left. Show usage limits`
        }
        // oxlint-disable-next-line shadcn/no-restyle -- the meter is the trigger: an unstyled button with its ring drawn inside
        className="outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset flex shrink-0 cursor-pointer items-center justify-center"
      >
        <UsageShowUsedContext value={showUsed}>
          <UsageCircleMeter remaining={remaining} />
        </UsageShowUsedContext>
      </PopoverTrigger>
      <PopoverPopup
        side="top"
        align="end"
        sideOffset={8}
        width="sm"
        padding="none"
        data-fork-tab-menu="composer"
        aria-label={gt`Usage limits`}
      >
        <ComposerLimitsMenu now={openedAt} />
      </PopoverPopup>
    </Popover>
  );
});

/** Mounted only while the menu is open, so the composer never subscribes to every environment's providers. */
function ComposerLimitsMenu(props: { readonly now: number }) {
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  return (
    <div
      data-fork-usage-scroller=""
      className="max-h-[min(28rem,calc(var(--available-height)-1rem))] overflow-y-auto py-1"
    >
      <UsageLimitsPooled presentations={presentations} now={props.now} compact />
    </div>
  );
}
