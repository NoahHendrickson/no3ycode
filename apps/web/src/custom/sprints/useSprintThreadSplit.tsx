/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Schema } from "effect";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";

import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { Button } from "~/components/ui/button";
import { Sheet, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { isElectron } from "~/env";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { observeResize } from "~/lib/observeResize";
import type { SideChatParentPanel } from "~/lib/sideChatPane";
import { useQuietThreadShell } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";

import { BotThreadsChildConversation } from "../bots/BotThreadsChild";
import { isListedSprint } from "../bots/botThreads";
import { closeBotThreadsChild, openBotThreadsPanel } from "../bots/botThreadsPanelStore";
import { otherInlinePanelsWidth, stageChatColumn } from "../bots/stagePanels";
import { trackForkPanelLiquidGlass } from "../forkPanelLiquidGlass";
import { ArrowLeftIcon, PanelLeftIcon } from "../icons/lucide-hugeicons";
import { StagePanelCloseButton } from "../stageColumns/StagePanelCloseButton";
import { SprintSplitSelection } from "../threadLaunchCards/forkThreadHost";
import { setSprintPanelTab } from "./sprintPanelState";
import { SPRINT_HEADER_TILE_HEIGHT, SprintTile } from "./SprintTile";

declare module "@tanstack/react-router" {
  interface HistoryState {
    forkSprintChild?: string;
  }
}

function useLeadRoom(row: HTMLElement | null) {
  const column = row && stageChatColumn(row);
  return useSyncExternalStore(
    (notify) => {
      if (!row || !column) return () => {};
      return observeResize([row, column], notify);
    },
    () => !!row && !!column && row.clientWidth - otherInlinePanelsWidth(row, column) >= 440 + 560,
  );
}

export function useSprintThreadSplit(
  thread: EnvironmentThreadShell | null,
  parentPanel: SideChatParentPanel,
  workspace: HTMLElement | null,
  maximized: boolean,
) {
  const navigate = useNavigate();
  const child = parentPanel.hostRef;
  const childKey = scopedThreadKey(child);
  const picked = useLocation({ select: (location) => location.state.forkSprintChild === childKey });
  // A coordinating member owns its delegates panel, but its project lead stays beside it.
  const owner = picked && thread ? threadParentOf(thread) : null;
  const parent = useQuietThreadShell(owner);
  const sprint = parent && isListedSprint(parent) ? parent : null;
  const key = owner && sprint ? scopedThreadKey(owner) : null;
  const row = key === null ? null : workspace;
  const wide = useLeadRoom(row);
  const [closed, setClosed] = useLocalStorage(
    `t3code:fork:lead-closed:${key}`,
    false,
    Schema.Boolean,
  );
  const [drawer, setDrawer] = useState<string | null>(null);
  if (drawer !== null && (wide || key === null || drawer !== childKey || maximized))
    setDrawer(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the routed child occupies the native glass panel's rectangle
  useLayoutEffect(() => {
    const column = row && stageChatColumn(row);
    if (row && column && !maximized) return trackForkPanelLiquidGlass(column, row);
    return undefined;
  }, [row, maximized]);

  if (!sprint || !owner || !key) return null;
  const inline = wide && !closed;
  const close = () => (wide ? setClosed(true) : setDrawer(null));
  const reopen = () => (wide ? setClosed(false) : setDrawer(childKey));
  const returnToProject = (list: boolean) => {
    closeBotThreadsChild(key);
    if (list) {
      setSprintPanelTab(key, "threads");
      openBotThreadsPanel(owner);
    }
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(owner) });
  };
  const openThread = (ref: ScopedThreadRef) => {
    setDrawer(null);
    if (scopedThreadKey(ref) !== childKey)
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(ref),
        state: { forkSprintChild: scopedThreadKey(ref) },
      });
    return true;
  };
  const title = (
    <>
      <SprintTile sprint={sprint} size={SPRINT_HEADER_TILE_HEIGHT} />
      <span className="truncate @max-sm/project-header:sr-only">{sprint.title}</span>
    </>
  );
  const show = "Open project chat";
  const lead = (
    <aside
      data-fork-sprint-lead=""
      className="order-first flex h-full min-h-0 w-110 max-w-full shrink-0 flex-col border-r border-border bg-background"
    >
      <WorkspacePageHeader
        electron={isElectron}
        reserveNativeControls={false}
        className="border-b border-border px-3"
      >
        <div className="flex min-w-0 flex-1 items-center [-webkit-app-region:no-drag]">
          <Button
            variant="ghost"
            size="sm"
            className="min-w-0 shrink"
            onClick={() => returnToProject(false)}
          >
            {title}
          </Button>
        </div>
        <span className="[-webkit-app-region:no-drag]">
          <StagePanelCloseButton label="Hide project chat" onClose={close} />
        </span>
      </WorkspacePageHeader>
      <SprintSplitSelection value={{ ownerKey: key, childKey, openThread }}>
        <BotThreadsChildConversation botRef={child} childRef={owner} parentPanel={parentPanel} />
      </SprintSplitSelection>
    </aside>
  );
  return {
    inline,
    lead: maximized ? null : inline ? (
      lead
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
            onClick={() => returnToProject(true)}
          >
            <ArrowLeftIcon />
          </Button>
        ) : (
          <>
            <Button variant="ghost" size="sm" className="min-w-0 shrink" onClick={reopen}>
              {title}
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label={show} title={show} onClick={reopen}>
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
        <StagePanelCloseButton label="Close thread" onClose={() => returnToProject(false)} />
      </span>
    ),
  };
}
