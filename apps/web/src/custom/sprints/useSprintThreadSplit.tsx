/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Schema } from "effect";
import { type ReactNode, useLayoutEffect, useState, useSyncExternalStore } from "react";

import { PreviewPanelShell } from "~/components/preview/PreviewPanelShell";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { Button } from "~/components/ui/button";
import { Sheet, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { isElectron } from "~/env";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useResizableWidth } from "~/hooks/useResizableWidth";
import { usePanelAnimationSettings, usePanelPresence } from "~/panelAnimations";
import { observeResize } from "~/lib/observeResize";
import type { SideChatParentPanel } from "~/lib/sideChatPane";
import { useQuietThreadShell } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";

import { BotThreadsChildConversation } from "../bots/BotThreadsChild";
import { isListedSprint } from "../bots/botThreads";
import { closeBotThreadsChild, openBotThreadsPanel } from "../bots/botThreadsPanelStore";
import {
  CONVERSATION_MIN_BESIDE_TWO_PANELS,
  otherInlinePanelsWidth,
  stageChatColumn,
} from "../bots/stagePanels";
import { trackForkPanelLiquidGlass } from "../forkPanelLiquidGlass";
import { ArrowLeftIcon, PanelLeftIcon } from "../icons/lucide-hugeicons";
import { StagePanelCloseButton } from "../stageColumns/StagePanelCloseButton";
import { SprintSplitSelection } from "../threadLaunchCards/forkThreadHost";
import { setSprintPanelTab, SPRINT_PANEL_DEFAULT_WIDTH } from "./sprintPanelState";
import { SPRINT_HEADER_TILE_HEIGHT, SprintTile } from "./SprintTile";

declare module "@tanstack/react-router" {
  interface HistoryState {
    forkSprintChild?: string;
  }
}

const PROJECT_CHAT_MIN_WIDTH = 320;

function useLeadRoom<T>(row: HTMLElement | null, select: (room: number) => T) {
  const column = row && stageChatColumn(row);
  return useSyncExternalStore(
    (notify) => {
      if (!row || !column) return () => {};
      return observeResize([row, column], notify);
    },
    () => {
      if (!row || !column) return select(0);
      const panel = row.querySelector<HTMLElement>(':scope > [data-preview-panel-side="left"]');
      return select(
        row.clientWidth -
          otherInlinePanelsWidth(row, panel ?? column, "minimum") -
          CONVERSATION_MIN_BESIDE_TWO_PANELS,
      );
    },
  );
}

function ProjectChatPanel(props: { row: HTMLElement | null; open: boolean; children: ReactNode }) {
  const maxWidth = useLeadRoom(props.row, (room) => Math.max(PROJECT_CHAT_MIN_WIDTH, room));
  const { width, handlers } = useResizableWidth({
    storageKey: "t3code:fork:project-chat-width",
    defaultWidth: SPRINT_PANEL_DEFAULT_WIDTH,
    minWidth: PROJECT_CHAT_MIN_WIDTH,
    maxWidth,
    edge: "right",
  });
  return (
    <PreviewPanelShell
      mode="inline"
      open={props.open}
      inlineSize={{ side: "left", width, handlers }}
    >
      {props.children}
    </PreviewPanelShell>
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
  const wide = useLeadRoom(row, (room) => room >= PROJECT_CHAT_MIN_WIDTH);
  const [closed, setClosed] = useLocalStorage(
    `t3code:fork:lead-closed:${key}`,
    false,
    Schema.Boolean,
  );
  const inline = wide && !closed && !maximized;
  const { active, durationMs } = usePanelAnimationSettings();
  const presence = usePanelPresence(inline, key, active && wide, key, durationMs);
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
    <>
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
    </>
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
            onClick={() => returnToProject(true)}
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
        <StagePanelCloseButton label="Close thread" onClose={() => returnToProject(false)} />
      </span>
    ),
  };
}
