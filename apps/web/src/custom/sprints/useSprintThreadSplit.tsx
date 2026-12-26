/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useLocation, useRouter } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { useLayoutEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { Sheet, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { usePanelAnimationSettings, usePanelPresence } from "~/panelAnimations";
import type { SideChatParentPanel } from "~/lib/sideChatPane";
import { useRightPanelStore } from "~/rightPanelStore";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { useQuietThreadShell } from "~/state/entities";
import { buildThreadRouteParams, isThreadRoutePathname } from "~/threadRoutes";

import { BotThreadsChildConversation } from "../bots/BotThreadsChild";
import { isListedSprint } from "../bots/botThreads";
import {
  closeBotThreadsChild,
  openBotThreadsPanel,
  toggleBotThreadsPanel,
  useBotThreadsPanelStore,
} from "../bots/botThreadsPanelStore";
import {
  CONVERSATION_MIN_BESIDE_TWO_PANELS,
  PROJECT_CHAT_MIN_WIDTH,
  stageChatColumn,
  stageFitsBothPanels,
} from "../bots/stagePanels";
import { trackForkPanelLiquidGlass } from "../forkPanelLiquidGlass";
import { ArrowLeftIcon, PanelLeftIcon } from "../icons/lucide-hugeicons";
import { restoreMaximizedRightPanel } from "../stageColumns/restoreMaximizedRightPanel";
import { StagePanelCloseButton } from "../stageColumns/StagePanelCloseButton";
import { SprintSplitSelection } from "../threadLaunchCards/forkThreadHost";
import { ProjectChatPanel, useLeadRoom } from "./ProjectChatPanel";
import {
  openInSprintPanel,
  setSprintPanelTab,
  sprintChildRouteState,
  sprintChildView,
} from "./sprintPanelState";
import { SPRINT_HEADER_TILE_HEIGHT, SprintTile } from "./SprintTile";

/** Where a project's chat sits beside its routed thread. `key` is null off a project thread. */
export function useProjectChatSeat(
  thread: EnvironmentThreadShell | null,
  child: ScopedThreadRef,
  workspace: HTMLElement | null,
  maximized: boolean,
) {
  const childKey = scopedThreadKey(child);
  const view = useLocation({ select: (location) => sprintChildView(location.state, childKey) });
  const owner = view && thread ? threadParentOf(thread) : null;
  const parent = useQuietThreadShell(owner);
  const sprint = parent && isListedSprint(parent) ? parent : null;
  const key = owner && sprint ? scopedThreadKey(owner) : null;
  const row = key === null ? null : workspace;
  const leadRow = view === "split" ? row : null;
  const wide = useLeadRoom(
    leadRow,
    (room) => room >= PROJECT_CHAT_MIN_WIDTH + CONVERSATION_MIN_BESIDE_TWO_PANELS,
  );
  const [closed, setClosed] = useLocalStorage(
    `t3code:fork:lead-closed:${key}`,
    false,
    Schema.Boolean,
  );
  const inline = wide && !closed && !maximized;
  return { childKey, view, owner, sprint, key, row, leadRow, wide, inline, setClosed };
}

export function useSprintThreadSplit(
  seat: ReturnType<typeof useProjectChatSeat>,
  parentPanel: SideChatParentPanel,
  workspace: HTMLElement | null,
  maximized: boolean,
) {
  const router = useRouter();
  const child = parentPanel.hostRef;
  const { childKey, view, owner, sprint, key, row, leadRow, wide, inline, setClosed } = seat;
  const { active, durationMs } = usePanelAnimationSettings();
  const presence = usePanelPresence(inline, key, active && wide, key, durationMs);
  const [drawer, setDrawer] = useState<string | null>(null);
  if (drawer !== null && (!leadRow || wide || drawer !== childKey || maximized)) setDrawer(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the routed child occupies the native glass panel's rectangle
  useLayoutEffect(() => {
    const column = row && stageChatColumn(row);
    if (row && column && !maximized) return trackForkPanelLiquidGlass(column, row);
    return undefined;
  }, [row, maximized]);

  const close = useStableCallback(() => (wide ? setClosed(true) : setDrawer(null)));
  const returnToProject = useStableCallback((target: "chat" | "threads" | "child") => {
    if (!owner || !key) return;
    const showPanel = target !== "chat";
    const showChild = target === "child";
    if (!showChild) closeBotThreadsChild(key);
    if (target === "threads") {
      setSprintPanelTab(key, "threads");
      openBotThreadsPanel(owner);
    }
    // The expanded sidebar may overlay the child but push the project page.
    const overlay = workspace
      ?.closest(
        '[data-slot="sidebar-wrapper"][data-sidebar-state="expanded"][data-fork-sidebar-overlay="true"]',
      )
      ?.querySelector('[data-slot="sidebar-container"]');
    const fits =
      workspace && stageFitsBothPanels(workspace.clientWidth - (overlay?.clientWidth ?? 0));
    void router
      .navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(owner) })
      .then(() => {
        if (!showPanel || !isThreadRoutePathname(router.state.location.pathname, owner)) return;
        // A drawer can only show one panel. Wait until the lead no longer borrows the child's panel.
        restoreMaximizedRightPanel(owner);
        const panel = useRightPanelStore.getState();
        if (
          panel.byThreadKey[key]?.isOpen &&
          (!fits || window.matchMedia(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY).matches)
        ) {
          panel.close(owner);
        }
        if (!useBotThreadsPanelStore.getState().openByBotKey[key]) {
          toggleBotThreadsPanel({ botRef: owner, threadRef: owner, trigger: null });
        }
        if (showChild) openInSprintPanel(owner, child);
      });
  });
  const reopen = () => {
    if (view === "full") returnToProject("child");
    else if (wide) setClosed(false);
    else setDrawer(childKey);
  };
  const showThreads = useStableCallback(() => returnToProject("threads"));
  const openThread = useStableCallback((ref: ScopedThreadRef) => {
    setDrawer(null);
    if (scopedThreadKey(ref) !== childKey)
      void router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(ref),
        state: sprintChildRouteState(ref, "split"),
      });
    return true;
  });
  if (!sprint || !owner || !key) return null;
  const title = (
    <>
      <SprintTile sprint={sprint} size={SPRINT_HEADER_TILE_HEIGHT} />
      <span className="truncate @max-sm/project-header:sr-only">{sprint.title}</span>
    </>
  );
  const show = "Open project chat";
  const lead = (
    <SprintSplitSelection
      value={{
        ownerKey: key,
        childKey,
        openThread,
        showThreads,
        closeLead: (
          <span className="[-webkit-app-region:no-drag]">
            <StagePanelCloseButton label="Hide project chat" onClose={close} />
          </span>
        ),
      }}
    >
      <BotThreadsChildConversation botRef={child} childRef={owner} parentPanel={parentPanel} />
    </SprintSplitSelection>
  );
  return {
    inline,
    lead: maximized ? null : presence.present ? (
      <ProjectChatPanel row={row} open={inline}>
        {lead}
      </ProjectChatPanel>
    ) : !wide && drawer === childKey ? (
      <Sheet
        open
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
      >
        <SheetPopup side="left" showCloseButton={false}>
          <SheetTitle className="sr-only">{sprint.title}</SheetTitle>
          {lead}
        </SheetPopup>
      </Sheet>
    ) : null,
    breadcrumb: (
      <div className="flex min-w-0 max-w-1/2 items-center gap-1 pr-2 @max-sm/project-header:gap-0 @max-sm/project-header:pr-0 [-webkit-app-region:no-drag]">
        {inline ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Back to the project's threads"
            onClick={showThreads}
          >
            <ArrowLeftIcon />
          </Button>
        ) : (
          <>
            <Button variant="ghost" size="sm" className="min-w-0 shrink" onClick={reopen}>
              {title}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              data-project-chat-toggle
              aria-label={show}
              title={show}
              onClick={reopen}
            >
              <PanelLeftIcon />
            </Button>
            <span aria-hidden className="px-1 text-icon-muted @max-sm/project-header:hidden">
              /
            </span>
          </>
        )}
      </div>
    ),
    closeChild: (
      <span className="[-webkit-app-region:no-drag]">
        <StagePanelCloseButton label="Close thread" onClose={() => returnToProject("chat")} />
      </span>
    ),
  };
}
