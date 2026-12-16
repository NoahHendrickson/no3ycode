/**
 * A Threads panel's parts — see `.fork/customizations.yaml#fork-bot-work-threads`: a stage column
 * between the conversation and the right panel, in the right panel's shell (a sheet where that is
 * one), listing the owner's work by status. A sprint's panel (sprints/SprintPanel) and a
 * coordinator's (coordinator/CoordinatorPanel) are built from its frame, list, search and controls.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { PanelAnimationDurationMs } from "@t3tools/contracts/settings";
import { useNavigate } from "@tanstack/react-router";
import { type ComponentProps, type MouseEvent, type ReactNode, useSyncExternalStore } from "react";

import { PreviewPanelShell } from "~/components/preview/PreviewPanelShell";
import { RightPanelSheet } from "~/components/RightPanelSheet";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { isElectron } from "~/env";
import { useNowMinute } from "~/hooks/useNowMinute";
import {
  type PreviewPanelInlineSize,
  usePreviewPanelInlineSize,
} from "~/hooks/usePreviewPanelInlineSize";
import { observeResize } from "~/lib/observeResize";
import { Button } from "~/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { cn } from "~/lib/utils";
import { usePanelPresence } from "~/panelAnimations";
import { useProjects, useQuietThreadShells } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import { formatRelativeTimeLabel } from "~/timestampFormat";
import { useUiStateStore } from "~/uiStateStore";

import { ThreadMachine, useThreadMachine } from "~/custom/ThreadMachine";
import { trackForkPanelLiquidGlass } from "../forkPanelLiquidGlass";
import { SearchIcon } from "../icons/lucide-hugeicons";
import { ListItem } from "../ListItem";
import { isUnreadMark } from "../markThreadsRead";
import { BotThreadsSectionMarkRead } from "../SidebarV2SectionMarkRead";
import {
  type SidebarV2SectionTrailing,
  SidebarV2StatusSectionHeader,
} from "../SidebarV2StatusSectionHeader";
import { SIDEBAR_V2_CARD_ALIGNMENT } from "../sidebarV2CardAlignment";
import { useSidebarV2CollapsedKeys } from "../sidebarV2ProjectGrouping";
import { SidebarV2StatusMark } from "../SidebarV2StatusIndicator";
import { openSidebarThreadMenu } from "../sidebarActionsBridge";
import { StagePanelCloseButton } from "../stageColumns/StagePanelCloseButton";
import { useBotThreadRowChips } from "./BotThreadRowChips";
import { BotThreadsPanelControls } from "./BotThreadsPanelControls";
import {
  BOT_WORK_GROUPS,
  type BotWorkGroupKey,
  type BotWorkRow,
  filterBotWork,
  groupBotWork,
} from "./botWork";
import {
  closeBotThreadsPanel,
  EMPTY_BOT_THREADS_VIEW,
  updateBotThreadsView,
  useBotThreadsPanelStore,
  useBotThreadsViewStore,
} from "./botThreadsPanelStore";
import { BOT_THREADS_PANEL_MIN_WIDTH, stageFitsBothPanels } from "./stagePanels";
import { useBotThreadsPanelOpen } from "./useBotWorkOwner";
import { useHeldBotWork } from "./useHeldBotWork";

/** Whether the stage row holds the conversation and both panels, kept current as it resizes. */
function useStageFitsBothPanels(row: HTMLElement | null): boolean {
  return useSyncExternalStore(
    (onChange) => (row === null ? () => {} : observeResize(row, onChange)),
    () => row === null || stageFitsBothPanels(row.clientWidth),
  );
}

export interface BotThreadsPanelProps {
  readonly botRef: ScopedThreadRef;
  /** The thread on screen: the bot's conversation, or one of its threads. */
  readonly threadRef: ScopedThreadRef;
  readonly workspaceLayoutElement: HTMLElement | null;
  /** Where the right panel is a sheet, this is one too. */
  readonly sheet: boolean;
  /** Held closed without forgetting it is open: a maximized right panel, a floating pane, or
      the right panel holding the one sheet slot. */
  readonly held: boolean;
  /** The right panel is open inline to its right; else this is the rightmost column. */
  readonly rightPanelInline: boolean;
  readonly animationsActive: boolean;
  readonly animationDurationMs: PanelAnimationDurationMs;
}

/** Rightmost inline, the panel's header is the one under Windows' caption buttons. */
export function botThreadsPanelRightmost(props: BotThreadsPanelProps): boolean {
  return !props.sheet && !props.rightPanelInline;
}

type RenderInline = (open: boolean, body: ReactNode, size: PreviewPanelInlineSize) => ReactNode;

/** The panel's column (or sheet), its motion and its width, around its header and body. */
export function BotThreadsPanelFrame(
  props: BotThreadsPanelProps & {
    readonly renderInline?: RenderInline | undefined;
    readonly defaultWidth: number;
    readonly children: ReactNode;
  },
) {
  const botKey = scopedThreadKey(props.botRef);
  const fitsBoth = useStageFitsBothPanels(props.workspaceLayoutElement);
  // A row narrowed below both panels keeps the right panel; this one waits for room.
  const open =
    useBotThreadsPanelOpen(props.botRef) && !props.held && !(props.rightPanelInline && !fitsBoth);
  const presence = usePanelPresence(
    open,
    botKey,
    props.animationsActive,
    botKey,
    props.animationDurationMs,
  );
  if (!presence.present) return null;
  const body = props.children;
  if (props.sheet) {
    return (
      <RightPanelSheet
        animationDurationMs={props.animationsActive ? props.animationDurationMs : 0}
        open={open}
        onClose={() => closeBotThreadsPanel(props.botRef)}
      >
        <PreviewPanelShell mode="sheet">{body}</PreviewPanelShell>
      </RightPanelSheet>
    );
  }
  return (
    <ResizableThreadsPanel
      renderInline={props.renderInline}
      row={props.workspaceLayoutElement}
      open={open}
      botKey={botKey}
      defaultWidth={props.defaultWidth}
    >
      {body}
    </ResizableThreadsPanel>
  );
}

function ResizableThreadsPanel(props: {
  renderInline?: RenderInline | undefined;
  row: HTMLElement | null;
  open: boolean;
  botKey: string;
  defaultWidth: number;
  children: ReactNode;
}) {
  const { row, open, botKey, children: body } = props;
  const sizing = usePreviewPanelInlineSize({
    container: row,
    widthStorageKey: `t3code:fork:bot-threads-panel-width:${botKey}`,
    defaultWidth: props.defaultWidth,
    floorWidth: BOT_THREADS_PANEL_MIN_WIDTH,
    otherPanels: "minimum",
  });
  const { observeRow: observeSizingRow } = sizing;
  // The docked panel takes the sidebar's native glass where the desktop has it; a sheet never does.
  const observeRow = (host: HTMLElement) => {
    const stopSizing = observeSizingRow(host);
    const stopGlass = row === null ? null : trackForkPanelLiquidGlass(host, row);
    return () => {
      stopGlass?.();
      stopSizing();
    };
  };
  const inlineSize = { ...sizing, observeRow };
  if (props.renderInline) return props.renderInline(open, body, inlineSize);
  return (
    <PreviewPanelShell mode="inline" open={open} inlineSize={inlineSize}>
      {body}
    </PreviewPanelShell>
  );
}

/** The bot's work in its groups, by the panel's search, filter and order, and the fold of each. */
export function useBotThreadsListing(botRef: ScopedThreadRef) {
  const botKey = scopedThreadKey(botRef);
  useHeldBotWork(botRef);
  const threads = useQuietThreadShells();
  const projects = useProjects();
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const sort = useBotThreadsPanelStore((state) => state.sort);
  const view = useBotThreadsViewStore((state) => state.byBotKey[botKey]) ?? EMPTY_BOT_THREADS_VIEW;
  const [folded, toggleFolded] = useSidebarV2CollapsedKeys(
    `t3code:fork:bot-threads-folded:v1:${botKey}`,
    (key): key is BotWorkGroupKey => BOT_WORK_GROUPS.some((group) => group.key === key),
  );
  const all = groupBotWork(
    threads,
    { environmentId: botRef.environmentId, threadId: botRef.threadId },
    (thread) =>
      resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        localVisits[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
      ),
    sort,
  );
  const projectIds = new Set(
    all.flatMap((group) =>
      group.rows.map(({ thread }) => `${thread.environmentId}:${thread.projectId}`),
    ),
  );
  return {
    botKey,
    view,
    all,
    groups: filterBotWork(all, view),
    folded,
    toggleFolded,
    /** The projects its work is in, for the filter. */
    projects: projects
      .filter((project) => projectIds.has(`${project.environmentId}:${project.id}`))
      .map((project) => ({ id: `${project.environmentId}:${project.id}`, title: project.title })),
  };
}

type BotThreadsListing = ReturnType<typeof useBotThreadsListing>;

/** The panel's header bar; the store reads which bot and thread it is on from its attributes. */
export function BotThreadsHeader(props: {
  readonly botKey: string;
  readonly currentThreadRef: ScopedThreadRef;
  readonly rightmost: boolean;
  /** Its gap and left inset; the right inset comes from the panel body. */
  readonly className: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex h-(--workspace-topbar-height) min-h-(--workspace-topbar-height) shrink-0 items-center border-b border-border",
        props.className,
        isElectron && "drag-region",
        isElectron && props.rightmost && "wco:pr-(--workspace-native-controls-inset)",
      )}
      data-fork-bot-threads-header=""
      // BOT_THREADS_PANEL_BOT_ATTRIBUTE and BOT_THREADS_PANEL_THREAD_ATTRIBUTE (the store reads them).
      data-fork-bot-threads-bot={props.botKey}
      data-fork-bot-threads-thread={scopedThreadKey(props.currentThreadRef)}
    >
      {props.children}
    </div>
  );
}

/** A list's search, always open across the panel's width, with its controls (`children`) at its
    end. Escape clears it. */
export function BotPanelSearchBar(props: {
  readonly label: string;
  readonly testId: string;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1 px-2 pt-2" data-fork-bot-threads-search-bar="">
      <InputGroup className="min-w-0 flex-1">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          aria-label={props.label}
          data-testid={props.testId}
          placeholder={props.label}
          value={props.query}
          onChange={(event) => props.onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || props.query === "") return;
            event.stopPropagation();
            props.onQueryChange("");
          }}
        />
      </InputGroup>
      {props.children}
    </div>
  );
}

/** The thread list's search, with filter and order at its end. */
export function BotThreadsSearchBar(props: {
  readonly listing: Pick<BotThreadsListing, "botKey" | "view" | "projects">;
}) {
  const { botKey, view, projects } = props.listing;
  return (
    <BotPanelSearchBar
      label="Search threads"
      testId="bot-threads-search-input"
      query={view.query}
      onQueryChange={(query) => updateBotThreadsView(botKey, { query })}
    >
      <BotThreadsPanelControls botKey={botKey} view={view} projects={projects} />
    </BotPanelSearchBar>
  );
}

export function BotThreadsCloseButton(props: { readonly botRef: ScopedThreadRef }) {
  return (
    <StagePanelCloseButton
      label="Close threads panel"
      onClose={() => closeBotThreadsPanel(props.botRef)}
    />
  );
}

/** The list, or why it is empty: `none` when the bot started nothing, a way back when the
    search and filters hide everything. */
export function BotThreadsListBody(props: {
  readonly listing: BotThreadsListing;
  readonly none: string;
  readonly children: ReactNode;
}) {
  const { listing } = props;
  if (listing.groups.length > 0) return props.children;
  if (listing.all.length === 0) {
    return <p className="px-3.5 py-3 text-sm text-muted-foreground">{props.none}</p>;
  }
  return (
    <div className="flex flex-col items-start gap-2 px-3.5 py-3">
      <p className="text-sm text-muted-foreground">No threads match.</p>
      <Button
        onClick={() => updateBotThreadsView(listing.botKey, EMPTY_BOT_THREADS_VIEW)}
        size="xs"
        variant="outline"
      >
        Clear search and filters
      </Button>
    </div>
  );
}

/** The groups in one list, each under the sidebar's status section header, which folds it and
    shows Mark all as read and `renderTrailing` (the card settings gear) on hover, as the
    sidebar's headers do. */
export function BotThreadsList(props: {
  readonly listing: BotThreadsListing;
  readonly currentThreadRef: ScopedThreadRef;
  /** Each row, keyed by its thread. */
  readonly renderRow: (row: BotWorkRow, current: boolean) => ReactNode;
  readonly renderTrailing: SidebarV2SectionTrailing;
}) {
  const { groups, folded, toggleFolded } = props.listing;
  return (
    // data-fork-bot-threads-list: the sidebar list rules (Flat Glass corners, the open gear's
    // Inlet surface) reach this list as well.
    <ul data-fork-bot-threads-list="" className="flex flex-col gap-0.5 px-2 pt-2 pb-3">
      {groups.flatMap((group, index) => {
        const collapsed = folded.has(group.key);
        return [
          <SidebarV2StatusSectionHeader
            key={`header:${group.key}`}
            section={{ label: group.label, testId: `bot-threads-group-${group.key}` }}
            isFirst={index === 0}
            collapsed={collapsed}
            onToggleCollapsed={() => toggleFolded(group.key)}
            renderTrailing={props.renderTrailing}
            renderMarkRead={() => (
              <BotThreadsSectionMarkRead
                unread={group.rows.flatMap(({ thread, card }) =>
                  isUnreadMark(card.kind) ? [thread] : [],
                )}
              />
            )}
          />,
          ...(collapsed
            ? []
            : group.rows.map((row) =>
                props.renderRow(
                  row,
                  row.thread.id === props.currentThreadRef.threadId &&
                    row.thread.environmentId === props.currentThreadRef.environmentId,
                ),
              )),
        ];
      })}
    </ul>
  );
}

/** What a row shows and does, whichever layout draws it. `onOpenThread` opens the thread
    somewhere other than the main column (a sprint's own panel). */
export function useBotThreadsRow(
  row: BotWorkRow,
  current: boolean,
  onOpenThread?: (ref: ScopedThreadRef) => void,
) {
  const { thread, card } = row;
  const navigate = useNavigate();
  const nowMinute = useNowMinute();
  // The row's own pull request, then its other merged ones.
  const pullRequests = useBotThreadRowChips(thread, thread.environmentId);
  const time = formatRelativeTimeLabel(
    thread.latestUserMessageAt ?? thread.updatedAt,
    Date.parse(`${nowMinute}:00.000Z`),
  ).replace(/ ago$/, "");
  const ref = scopeThreadRef(thread.environmentId, thread.id);
  return {
    status: card.topStatus,
    seed: scopedThreadKey(ref),
    title: thread.title,
    machine: <ThreadMachine tooltip machine={useThreadMachine(thread.environmentId)} />,
    modelPick: thread.source.forkModelPick,
    time,
    pullRequest: pullRequests[0] ?? null,
    pullRequests,
    branch: thread.branch,
    hasWorktree: thread.worktreePath !== null,
    current,
    onOpen: () => {
      if (onOpenThread !== undefined) {
        onOpenThread(ref);
        return;
      }
      if (current) return;
      void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
    },
    // The thread's own menu.
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      openSidebarThreadMenu(ref, { x: event.clientX, y: event.clientY });
    },
  };
}

/** A bot panel's thread row: its status mark, then the title and time over `detail`. With
    `arm`, an arm drops from the mark and turns into the detail's last line (a sprint card's
    status line). The sprint and coordinator panels share it, so they keep one focus, current and
    menu behaviour. */
export function BotThreadsRowFrame(props: {
  readonly status: ComponentProps<typeof SidebarV2StatusMark>["status"];
  readonly seed: string;
  readonly title: string;
  readonly machine?: ReactNode;
  readonly modelPick?: string | undefined;
  /** Relative time without " ago", as the row shows it. */
  readonly time: string;
  readonly current: boolean;
  readonly onOpen: () => void;
  readonly onContextMenu?: ((event: MouseEvent<HTMLElement>) => void) | undefined;
  readonly detail: ReactNode;
  readonly arm?: boolean;
  /** Marks ahead of the time's slot (a compact card's pull request). */
  readonly marks?: ReactNode;
  /** The time's slot, when something more than the time fills it (a card's row actions). */
  readonly trailing?: ReactNode;
}) {
  const { onContextMenu } = props;
  return (
    // A status section's row, as the sidebar's are: hovering it shows its header's gear.
    <li data-fork-status-section="">
      <ListItem
        // A div, as the sidebar's rows are, so the row actions can sit inside it.
        nativeButton={false}
        render={<div />}
        aria-current={props.current ? "page" : undefined}
        // A menu the row holds is portaled out of it, but React still bubbles its events here.
        onClick={(event) => {
          if (event.currentTarget.contains(event.target as Node)) props.onOpen();
        }}
        onContextMenu={
          onContextMenu === undefined
            ? undefined
            : (event) => {
                if (event.currentTarget.contains(event.target as Node)) onContextMenu(event);
              }
        }
        className={cn(
          "group/bot-row grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 gap-y-1.5 py-1.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          // The sidebar card's inset and hover, so the rows line up with the section headers.
          SIDEBAR_V2_CARD_ALIGNMENT.cardPad,
          props.current ? "bg-accent" : "hover:bg-sidebar-row-hover",
        )}
        title={props.modelPick}
        aria-description={props.modelPick}
        data-testid="bot-threads-row"
      >
        {/* The title's type, so the mark centres on the title's first line at any size. The
            sidebar's title and second-line types (Basic UI kit 551:2943), so the rows follow
            Sidebar font size (owner). */}
        <span className="flex h-lh w-3 shrink-0 items-center justify-center text-sidebar-title">
          <SidebarV2StatusMark status={props.status} seed={props.seed} idle="dot" />
        </span>
        <span className="@container/thread flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sidebar-title text-foreground">
            {props.title}
          </span>
          {props.machine}
          {props.marks}
          {props.trailing ?? (
            <span className="shrink-0 text-sidebar-label text-muted-foreground tabular-nums">
              {props.time}
            </span>
          )}
        </span>
        {props.arm === true ? (
          // Turns 3/8 of a status line above the detail's end: the middle of its lowercase letters.
          // Set in half the 12px mark column less half its 1px line, so the line centres on the mark.
          <span
            aria-hidden
            // oxlint-disable-next-line shadcn/no-arbitrary-values -- 5.5px is off the spacing scale; lh keeps the turn on the sidebar font size
            className="col-start-1 row-start-2 ms-[5.5px] -me-2.5 mb-[0.375lh] self-stretch rounded-bl-md border-b border-l border-muted-foreground/60 text-sidebar-meta"
          />
        ) : null}
        {props.detail == null ? null : (
          <span className="col-start-2 row-start-2 min-w-0">{props.detail}</span>
        )}
      </ListItem>
    </li>
  );
}
