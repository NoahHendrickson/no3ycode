import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChartNoAxesColumnIcon,
  SettingsIcon,
  GiftIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { T, useGT } from "gt-react";
import { memo } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";

import { useAtomValue } from "@effect/atom-react";
import { useEnvironmentIdentificationMode } from "../../hooks/useSettings";
import { useHiddenNavigationEntries } from "../../hooks/useHiddenNavigationEntries";
import { shortcutLabelForCommand } from "../../keybindings";
import {
  navigateHistory,
  useCanNavigateHistory,
  type HistoryDirection,
} from "../../navigationHistory";
import { hasMcpFailuresAtom } from "../../state/presentation";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useWrappedUnopened } from "../../state/wrappedNotice";
/* fork:begin fork-hidden-wrapped — see .fork/customizations.yaml#fork-hidden-wrapped */
import { FORK_SHOWS_WRAPPED } from "@t3tools/client-runtime/state/wrapped-notice";
/* fork:end fork-hidden-wrapped */
import { cn } from "../../lib/utils";
import {
  resolveEnvironmentIdentificationPillLabel,
  useEnvironmentStageLabel,
} from "../SidebarStageBackdrop";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebarMobile,
} from "../ui/sidebar";
import { isSidebarUtilityPage, useNavigateToMainApp } from "./mainAppLocation";
import { SidebarThreadUndoNotice } from "./SidebarThreadUndoNotice";
import { SidebarHostPressureWarning } from "./SidebarHostPressureWarning";
import { SidebarProviderUpdatePill } from "./SidebarProviderUpdatePill";
import { SidebarUpdateArchitectureWarning, SidebarUpdatePill } from "./SidebarUpdatePill";
import { observeResize } from "~/lib/observeResize";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
/* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
   The header draws no brand link, so upstream's Link import goes with it. */
/* fork:end fork-sidebar-chrome */
/* fork:begin fork-music-panel — see .fork/customizations.yaml#fork-music-panel */
import { SidebarMusicButton } from "../../custom/music/SidebarMusicButton";
import { SidebarMusicStrip } from "../../custom/music/MusicStrip";
/* fork:end fork-music-panel */
/* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
import { SidebarModeTabs } from "../../custom/SidebarModeTabs";
/* fork:end fork-chat-mode */
/* fork:begin fork-separate-provider-updates — see .fork/customizations.yaml#fork-separate-provider-updates */
import { SidebarProviderUpdatesButton } from "~/custom/SidebarProviderUpdatesButton";
/* fork:end fork-separate-provider-updates */
/* fork:begin fork-sidebar-profiles — see .fork/customizations.yaml#fork-sidebar-profiles */
import { SidebarProfileMenu } from "~/custom/sidebarProfile/SidebarProfileMenu";
/* fork:end fork-sidebar-profiles */

export const SidebarChromeHeader = memo(function SidebarChromeHeader({
  isElectron,
  /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
  modeTabs,
  /* fork:end fork-chat-mode */
}: {
  isElectron: boolean;
  /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
  modeTabs?: ReactNode;
  /* fork:end fork-chat-mode */
}) {
  /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
     Everything from here to the fence's end diverges from upstream: the
     header's drawn spacing, inline toggle, pill, and trailing fork brand. */
  const stageLabel = useEnvironmentStageLabel();
  const environmentIdentificationMode = useEnvironmentIdentificationMode();
  const gt = useGT();
  const pillLabel =
    environmentIdentificationMode === "pill"
      ? resolveEnvironmentIdentificationPillLabel(stageLabel)
      : null;

  return (
    <div
      className={cn(
        // The controls own their drawn edge insets: native traffic lights occupy
        // the first 52px on macOS, while the brand ends 16px from the far edge.
        "@container/sidebar-header relative flex h-[var(--workspace-topbar-height)] shrink-0 flex-row items-center gap-2 px-0",
        isElectron && "drag-region",
      )}
      // The collapsed-sidebar peek card hides this row (fork-sidebar-peek).
      data-fork-sidebar-header=""
    >
      {/* The toggle sits inline here rather than floating over the workspace, so
          it reads as belonging to the panel it collapses. The mobile-only
          visibility class is gone with it: that existed because the desktop
          toggle lived in AppSidebarLayout's fixed SidebarControl, which now
          renders only while the panel is shut.

          The left inset clears native traffic lights on macOS and centres the
          16px glyph at x=99. Everywhere else it reduces to the
          safe-area gutter. */}
      {/* oxlint-disable-next-line shadcn/no-arbitrary-values -- the inset is a runtime variable, not a scale value */}
      <div className="flex items-center pl-[var(--workspace-controls-left)]">
        <SidebarTrigger
          aria-label={gt`Toggle main sidebar`}
          // oxlint-disable-next-line shadcn/no-restyle -- the fork's chrome restyles the trigger
          className="[:hover,[data-pressed]]:bg-sidebar-row-hover focus-visible:ring-ring focus-visible:ring-offset-sidebar [&_svg]:size-4! [&_svg]:text-sidebar-muted-foreground/80! [&_svg]:opacity-100!"
        />
        {/* Upstream's desktop back/forward pair follows the toggle; the flat header has no backdrop. */}
        {isElectron ? (
          <div className="hidden items-center md:flex">
            <HistoryNavigationButton direction="back" onBackdrop={false} />
            <HistoryNavigationButton direction="forward" onBackdrop={false} />
          </div>
        ) : null}
      </div>
      {/* Preserve the existing identification setting without changing the
          default header: only the explicit pill mode adds this badge. */}
      {pillLabel ? (
        <Badge
          // oxlint-disable-next-line shadcn/no-restyle -- the fork's chrome pill
          className="ml-1 hidden rounded-full border-0 bg-sidebar-control-surface px-1.5 text-sidebar-foreground @[15rem]/sidebar-header:inline-flex"
          data-environment-identification="pill"
          size="sm"
          variant="secondary"
        >
          {pillLabel}
        </Badge>
      ) : null}
      {/* fork:end fork-sidebar-chrome */}
      {/* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode
          ml-auto holds the tabs on the header's trailing edge; the header draws no brand. */}
      {modeTabs ? (
        <div className="mr-3 ml-auto flex shrink-0 [-webkit-app-region:no-drag]">{modeTabs}</div>
      ) : null}
      {/* fork:end fork-chat-mode */}
    </div>
  );
});

export function SidebarBrandWidthProbe({
  isElectron,
  onWidthChange,
}: {
  isElectron: boolean;
  onWidthChange: (width: number) => void;
}) {
  const observeWidth = (probe: HTMLDivElement) => {
    return observeResize(probe, ([entry]) => {
      if (entry) onWidthChange(entry.borderBoxSize[0]?.inlineSize ?? probe.offsetWidth);
    });
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none invisible fixed top-0 left-0 flex w-max border-r border-transparent"
      ref={observeWidth}
    >
      {/* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
          Measures [toggle][back/forward on desktop] … [Code / Chat switch]: a hidden copy of the
          switch, so every theme's strip width counts. The pill hides under 15rem, so it's left out. */}
      {/* oxlint-disable-next-line shadcn/no-arbitrary-values -- the inset is a runtime variable, not a scale value */}
      <div className="flex items-center gap-2 pl-[var(--workspace-controls-left)]">
        <span className="flex shrink-0">
          <span className="size-[var(--workspace-titlebar-control-size)] shrink-0" />
          {isElectron ? (
            <span className="w-[calc(2*var(--workspace-titlebar-control-size))] shrink-0" />
          ) : null}
        </span>
        <span className="mr-3 flex shrink-0">
          <SidebarModeTabs mode="code" onModeChange={() => {}} />
        </span>
      </div>
      {/* fork:end fork-sidebar-chrome */}
    </div>
  );
}

function HistoryNavigationButton({
  direction,
  onBackdrop,
}: {
  direction: HistoryDirection;
  onBackdrop: boolean;
}) {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const enabled = useCanNavigateHistory(direction);
  const gt = useGT();
  const label = direction === "back" ? gt`Go back` : gt`Go forward`;
  const shortcutLabel = shortcutLabelForCommand(
    keybindings,
    direction === "back" ? "navigation.back" : "navigation.forward",
  );
  const Icon = direction === "back" ? ArrowLeftIcon : ArrowRightIcon;
  return (
    <SharedTooltipTrigger
      render={
        <Button
          aria-label={label}
          className={cn(
            "[-webkit-app-region:no-drag]",
            onBackdrop && "relative top-auto translate-y-0",
          )}
          disabled={!enabled}
          onClick={() => navigateHistory(direction)}
          size="icon-sm"
          variant={onBackdrop ? "media-navigation" : "ghost"}
        />
      }
      label={
        <>
          {label}
          {shortcutLabel ? ` (${shortcutLabel})` : ""}
        </>
      }
      side="bottom"
    >
      <Icon className="size-3.5" />
    </SharedTooltipTrigger>
  );
}

function SidebarUtilityItem({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    // Shrinks only when the footer row runs out of room.
    <SidebarMenuItem className="min-w-0 *:max-w-full">
      <SharedTooltipTrigger
        render={
          <SidebarMenuButton aria-label={label} onClick={onClick} size="icon">
            {icon}
          </SidebarMenuButton>
        }
        label={label}
      />
    </SidebarMenuItem>
  );
}

const SidebarUtilityMenu = memo(function SidebarUtilityMenu() {
  const navigate = useNavigate();
  const navigateToMainApp = useNavigateToMainApp();
  const gt = useGT();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const isOnUtilityPage = useLocation({
    select: (location) => isSidebarUtilityPage(location.pathname),
  });
  const hasMcpFailures = useAtomValue(hasMcpFailuresAtom);
  const isWrappedUnopened = useWrappedUnopened();
  const [hiddenEntries] = useHiddenNavigationEntries();
  const closeMobileSidebar = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };
  const handleSettingsClick = () => {
    closeMobileSidebar();
    void navigate({ to: "/settings" });
  };

  const handleUsageClick = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
    void navigate({ to: "/usage" });
  };

  const handleWrappedClick = () => {
    closeMobileSidebar();
    void navigate({ to: "/wrapped" });
  };

  const handleBackClick = () => {
    closeMobileSidebar();
    void navigateToMainApp();
  };

  return (
    // Keep room for undo and updates at the minimum sidebar width.
    <SidebarMenu
      /* fork:begin fork-sidebar-profiles — see .fork/customizations.yaml#fork-sidebar-profiles
         The profile menu is one more icon: beside it the icons narrow, as under host pressure, and
         what still cannot fit wraps. */
      className="flex-row flex-wrap items-center @max-[14.5rem]:has-[[data-fork-sidebar-profile-menu]]:[&_[data-size=icon]]:max-w-6 @max-[14.5rem]:has-[[data-host-pressure]]:[&_[data-size=icon]]:max-w-6"
      /* fork:end fork-sidebar-profiles */
    >
      {isOnUtilityPage ? (
        <SidebarMenuItem className="min-w-0 flex-1">
          <SidebarMenuButton onClick={handleBackClick}>
            <ArrowLeftIcon />
            <span>
              <T>Back</T>
            </span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ) : (
        <>
          {/* fork:begin fork-sidebar-profiles — see .fork/customizations.yaml#fork-sidebar-profiles */}
          <SidebarProfileMenu />
          {/* fork:end fork-sidebar-profiles */}
          <SidebarUtilityItem
            icon={
              <>
                <SettingsIcon />
                {hasMcpFailures ? (
                  <span
                    aria-hidden
                    className="absolute right-1 top-1 size-2 rounded-full bg-warning ring-2 ring-sidebar"
                  />
                ) : null}
              </>
            }
            label={gt`Settings`}
            onClick={handleSettingsClick}
          />
          {/* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
              Upstream's Pull requests icon is gone: the chrome's labeled row
              (custom/SidebarV2ChromeRows) is its only door. The Issues icon is
              gone too; the command palette's "Open issues" still opens the list. */}
          {/* fork:end fork-sidebar-chrome */}
          {!hiddenEntries.includes("usage") ? (
            <SidebarUtilityItem
              icon={<ChartNoAxesColumnIcon />}
              label={gt`Usage`}
              onClick={handleUsageClick}
            />
          ) : null}
          {/* fork:begin fork-hidden-wrapped — see .fork/customizations.yaml#fork-hidden-wrapped */}
          {FORK_SHOWS_WRAPPED ? (
            <SidebarUtilityItem
              icon={
                <>
                  <GiftIcon />
                  {isWrappedUnopened ? (
                    <span
                      aria-hidden
                      className="absolute right-1 top-1 size-2 rounded-full bg-primary ring-2 ring-sidebar"
                    />
                  ) : null}
                </>
              }
              label={gt`Wrapped 2026`}
              onClick={handleWrappedClick}
            />
          ) : null}
          {/* fork:end fork-hidden-wrapped */}
        </>
      )}
      {/* fork:begin fork-music-panel — see .fork/customizations.yaml#fork-music-panel */}
      <SidebarMusicButton />
      {/* fork:end fork-music-panel */}
      <SidebarThreadUndoNotice />
      <SidebarHostPressureWarning />
      {/* fork:begin fork-separate-provider-updates — see .fork/customizations.yaml#fork-separate-provider-updates */}
      <SidebarProviderUpdatesButton />
      {/* fork:end fork-separate-provider-updates */}
      <SidebarUpdatePill />
    </SidebarMenu>
  );
});

export const SidebarChromeFooter = memo(function SidebarChromeFooter({
  isElectron,
}: {
  isElectron: boolean;
}) {
  return (
    <SidebarFooter className="@container">
      {/* Half the footer's gap: the icon buttons below already have space above their icons. */}
      <div className="-mb-1 flex flex-col gap-2 empty:hidden">
        <SidebarProviderUpdatePill />
        <SidebarUpdateArchitectureWarning />
        {/* fork:begin fork-music-panel — see .fork/customizations.yaml#fork-music-panel */}
        <SidebarMusicStrip />
        {/* fork:end fork-music-panel */}
      </div>
      <div className={cn(isElectron && "drag-region")}>
        <SidebarUtilityMenu />
      </div>
    </SidebarFooter>
  );
});
