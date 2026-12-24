/**
 * The tab strip and the non-Threads tabs of a sprint's Threads panel — see
 * `.fork/customizations.yaml#fork-sprints`. The strip sits in the panel's header in place of its
 * title: the open tab shows its icon and name, the others their icon alone. Threads stays the
 * panel's own list.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import type { ComponentType } from "react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useQuietThreadShell } from "~/state/entities";

import {
  BookOpenIcon,
  GitPullRequestIcon,
  MessagesSquareIcon,
  SettingsIcon,
} from "../icons/lucide-hugeicons";

import { RightPanelOwnerContext } from "../rightPanelOwnerContext";
import { Tab, Tabs } from "../Tabs";
import { SprintContext } from "./SprintContext";
import { SprintPullRequests } from "./SprintPullRequests";
import { SprintSettings } from "./SprintSettings";
import {
  isSprintPanelTab,
  SPRINT_PANEL_TABS,
  type SprintPanelTab,
  setSprintPanelTab,
} from "./sprintPanelState";

/** Threads wears the Threads panel toggle's messages icon. */
const TAB_ICONS: Record<SprintPanelTab, ComponentType<{ readonly className?: string }>> = {
  threads: MessagesSquareIcon,
  pullRequests: GitPullRequestIcon,
  context: BookOpenIcon,
  settings: SettingsIcon,
};

export function SprintPanelTabStrip(props: {
  readonly sprintKey: string;
  readonly tab: SprintPanelTab;
}) {
  return (
    // Scrolls sideways where the panel is too narrow for every tab beside the header's buttons.
    <div className="flex min-w-0 flex-1 overflow-x-auto [-webkit-app-region:no-drag] [scrollbar-width:none]">
      <h2 className="sr-only">{SPRINT_PANEL_TABS.find((tab) => tab.id === props.tab)?.label}</h2>
      <Tabs
        aria-label="Project"
        value={[props.tab]}
        onValueChange={(value) => {
          const next = value[0];
          if (isSprintPanelTab(next)) setSprintPanelTab(props.sprintKey, next);
        }}
        // lg: the track's 2px inset leaves 32px tabs (owner).
        size="lg"
        track="none"
        data-fork-sprint-tabs=""
      >
        {SPRINT_PANEL_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          const open = tab.id === props.tab;
          // One element per tab whether open or not, so its name can open and close in place.
          return (
            <Tooltip key={tab.id}>
              <TooltipTrigger
                render={
                  <Tab
                    value={tab.id}
                    aria-label={tab.label}
                    // An icon's width of side room, so a closed tab is nearly square.
                    className="px-1.5"
                    data-testid={`sprint-tab-${tab.id}`}
                  />
                }
              >
                {/* One child: the strip's glide holds a tab's first child still as the pill moves. */}
                <span className="flex items-center">
                  <Icon className="size-4 shrink-0" />
                  {/* The name's column opens from nothing on the glide's own timing, so the pill
                      slides and grows as one; reduced motion keeps only the fade. */}
                  <span
                    aria-hidden
                    className={cn(
                      "grid transition-[grid-template-columns,opacity] duration-240 ease-(--ease-drawer) motion-reduce:transition-opacity",
                      open ? "opacity-100" : "opacity-0",
                    )}
                    style={{ gridTemplateColumns: open ? "1fr" : "0fr" }}
                  >
                    <span className="overflow-hidden whitespace-nowrap">
                      <span className="block ps-1.5 pe-0.5 text-interface-label">{tab.label}</span>
                    </span>
                  </span>
                </span>
              </TooltipTrigger>
              <TooltipPopup side="bottom">{tab.label}</TooltipPopup>
            </Tooltip>
          );
        })}
      </Tabs>
    </div>
  );
}

export function SprintPanelTabContent(props: {
  readonly sprintRef: ScopedThreadRef;
  readonly tab: Exclude<SprintPanelTab, "threads">;
}) {
  const shell = useQuietThreadShell(props.sprintRef);
  const folder = shell?.worktreePath ?? null;
  if (props.tab === "pullRequests") {
    return (
      // A PR opens in the sprint's side panel: its thread has its own, which is not on screen.
      <RightPanelOwnerContext value={props.sprintRef}>
        <SprintPullRequests sprintRef={props.sprintRef} />
      </RightPanelOwnerContext>
    );
  }
  if (shell === null || folder === null) return null;
  // Keyed by sprint, so an open item or a draft never carries over to another sprint.
  const key = scopedThreadKey(props.sprintRef);
  return props.tab === "settings" ? (
    <SprintSettings key={key} sprint={{ ...shell, worktreePath: folder }} />
  ) : (
    <SprintContext key={key} sprintRef={props.sprintRef} folder={folder} />
  );
}
