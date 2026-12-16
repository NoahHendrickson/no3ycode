import { mergeProps } from "@base-ui/react/merge-props";
import { deadlineAfter } from "@t3tools/client-runtime/clock";
import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { hostChildGroupKey, threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { canSnooze, effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import {
  AuthOrchestrationOperateScope,
  type ContextMenuSource,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { type ReactNode, useState } from "react";
import { shallow } from "zustand/shallow";

import { contextMenuSourceOf, openContextMenuFromKeyboard } from "~/contextMenuSource";
import { useThreadDisplayedPullRequest } from "~/components/ThreadStatusIndicators";
import { ThreadMachineLabel, useThreadMachine } from "../ThreadMachine";
import { useThreadIntentPrefetch } from "~/components/sidebar/useThreadIntentPrefetch";
import { useNowAfter } from "~/hooks/useDeadline";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";
import { useProject, useServerConfigs } from "~/state/entities";
import { useEnvironmentScopeDenied } from "~/state/session";
import { useClientSettings } from "~/hooks/useSettings";
import { useSnoozeWakeClock } from "~/components/Sidebar.logic";
import { useSnoozeGateNow } from "../useSnoozeGateNow";
import { useUiStateStore } from "~/uiStateStore";

import { useBotThreadsOpenChild } from "../bots/botThreadsPanelStore";
import { useBotThreadsPanelOpen } from "../bots/useBotWorkOwner";
import { BotThreadRowTrailingView } from "../bots/BotThreadRowActions";
import { ThreadRenameInput } from "~/components/sidebar/SidebarThreadRow";
import { sidebarThreadActions } from "../sidebarActionsBridge";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { useForkThreadModel } from "../forkThreadModel";
import {
  PROJECT_ROW_OFFSET,
  THREAD_TITLE_TYPE,
  threadCardRecedeStatus,
  threadCardTitleClassName,
  threadCardTitleRecedes,
  threadRowOpenSurfaceClassName,
  threadRowShape,
  threadRowSurfaceClassName,
} from "../sidebarV2RowPolicy";
import { useSidebarRowHoverCard } from "../SidebarRowHoverCard";
import { ThreadCardProjectModel } from "../SidebarV2ThreadCardSubtitle";
import { SIDEBAR_V2_CARD_ALIGNMENT } from "../sidebarV2CardAlignment";
import { sidebarV2CardStatusFor, type SidebarV2CardTopStatus } from "../sidebarV2CardStatus";
import { sidebarV2StatusBucketForKind } from "../sidebarV2StatusGrouping";
import { SidebarV2IconButton } from "../SidebarV2IconButton";
import { useSidebarV2CollapsedKeys } from "../sidebarV2ProjectGrouping";
import { SidebarV2SectionCaret } from "../SidebarV2SectionLabel";
import { SidebarV2StatusMark } from "../SidebarV2StatusIndicator";
import { SIDEBAR_V2_TRAILING_OFFSET } from "../sidebarV2TrailingColumn";
import { SprintTileMark, useSprintTileDrawn } from "./SprintTile";
import { useSprintSortable } from "./sidebarSprintOrder";

const TILE_HEIGHT = 22;
const refOf = (thread: EnvironmentThreadShell) => scopeThreadRef(thread.environmentId, thread.id);
const isKey = (key: string): key is string => key.length > 0;

export interface SprintListDetails {
  readonly dragListeners: ReturnType<typeof useSprintSortable>["listeners"];
  readonly tile: ReactNode;
  readonly fold: ReactNode;
  readonly groupActive: boolean;
  readonly childActive: boolean;
  readonly childrenVisible: boolean;
}

export interface ProjectChildMenu {
  readonly isPinned: boolean;
  readonly isSettled: boolean;
  readonly isSnoozed: boolean;
  readonly settlement: boolean;
  readonly snooze: boolean;
  readonly setPinned: (pinned: boolean) => void;
}

interface ListProps {
  readonly onContextMenu: (
    ref: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
    row: ProjectChildMenu,
  ) => void;
  readonly rename: {
    readonly key: string;
    readonly title: string;
    readonly onTitleChange: (title: string) => void;
    readonly onCommit: (ref: ScopedThreadRef, title: string) => void;
    readonly onCancel: () => void;
  } | null;
  readonly activeProjectKey: string | null;
  readonly activeThreadKey: string | null;
  readonly revealRef: (row: HTMLElement | null, key: string) => (() => void) | undefined;
  readonly onOpen: (ref: ScopedThreadRef) => void;
  readonly renderPullRequest: (
    thread: EnvironmentThreadShell,
    pr: ReturnType<typeof useThreadDisplayedPullRequest>,
  ) => ReactNode;
  readonly compact: boolean;
  readonly showProviderIcons: boolean;
  readonly rowSize: string;
  readonly renderSprint: (sprint: EnvironmentThreadShell, details: SprintListDetails) => ReactNode;
}

const IDLE_GRACE_MS = 10 * 60_000;
const Choices = Schema.Record(Schema.String, Schema.Literals(["pinned", "hidden"]));
type Choices = typeof Choices.Type;
type Choose = (key: string, pinned: boolean) => void;
const NO_CHOICES: Choices = {};

interface SprintThreadRow {
  readonly pinned: boolean;
  readonly thread: EnvironmentThreadShell;
  readonly topStatus: SidebarV2CardTopStatus;
}

export function sprintThreadLists(
  sprints: readonly EnvironmentThreadShell[],
  threads: readonly EnvironmentThreadShell[],
  localVisits: Readonly<Record<string, string>>,
  routeKey: string | null,
  choices: Choices,
  previous: ReadonlyMap<string, number>,
  expiredThrough: number,
  panelChild: ScopedThreadRef | null = null,
  renamingKey: string | null = null,
) {
  // A nested panel conversation is represented by its direct child under the project.
  let openKey = routeKey;
  if (panelChild) {
    const seen = new Set<string>();
    let current = panelChild;
    while (!seen.has(scopedThreadKey(current))) {
      seen.add(scopedThreadKey(current));
      const { threadId, environmentId } = current;
      const thread = threads.find(
        (candidate) => candidate.id === threadId && candidate.environmentId === environmentId,
      );
      const parent = thread && threadParentOf(thread);
      if (!parent) break;
      if (scopedThreadKey(parent) === routeKey) {
        openKey = scopedThreadKey(current);
        break;
      }
      current = parent;
    }
  }
  const visibleUntil = new Map<string, number>();
  let nextExpiry = Infinity;
  const lists = new Map<string, SprintThreadRow[]>();
  for (const sprint of sprints) lists.set(scopedThreadKey(refOf(sprint)), []);
  for (const thread of threads) {
    if (thread.archivedAt !== null) continue;
    const parent = threadParentOf(thread);
    if (parent === null) continue;
    const rows = lists.get(scopedThreadKey(parent));
    if (!rows) continue;
    const key = scopedThreadKey(refOf(thread));
    const pinned = choices[key] === "pinned";
    const open = key === openKey;
    const held = pinned || key === renamingKey;
    const { kind, topStatus } = sidebarV2CardStatusFor(thread, localVisits, null);
    const bucket = sidebarV2StatusBucketForKind(kind);
    // An open or busy row has no deadline. Leaving either state starts one full window.
    let until = Infinity;
    if (!open && bucket === "idle") {
      const before = previous.get(key);
      const completedAt = thread.latestRun?.completedAt;
      until =
        before === Infinity
          ? deadlineAfter(IDLE_GRACE_MS)
          : (before ?? (completedAt ? Date.parse(completedAt) + IDLE_GRACE_MS : 0));
      if (until >= expiredThrough) nextExpiry = Math.min(nextExpiry, until + 1);
      else if (!held) continue;
    }
    visibleUntil.set(key, until);
    // Undoing settlement should restore only the time left on the original idle timer.
    if (!open && !held && hostChildGroupKey(thread, kind, bucket) === "settled") continue;
    rows.push({ thread, topStatus, pinned });
  }
  for (const rows of lists.values()) {
    rows.sort(({ thread: a }, { thread: b }) =>
      (b.latestUserMessageAt ?? b.updatedAt).localeCompare(a.latestUserMessageAt ?? a.updatedAt),
    );
  }
  return { lists, visibleUntil, nextExpiry };
}

export function SidebarV2SprintList(
  props: ListProps & {
    readonly foldedRows: ReactNode;
    readonly openThreadKey: string | null;
    readonly sprints: readonly EnvironmentThreadShell[];
    readonly threads: readonly EnvironmentThreadShell[];
  },
) {
  const [collapsed, toggle] = useSidebarV2CollapsedKeys(
    "t3code:fork:sidebar-v2-folded-sprints:v1",
    isKey,
  );
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const [choices, setChoices] = useLocalStorage(
    "t3code:fork:sidebar-v2-project-threads:v1",
    NO_CHOICES,
    Choices,
  );
  const [previous, setPrevious] = useState(() => ({
    visibleUntil: new Map<string, number>(),
    nextExpiry: Infinity,
  }));
  const owner = props.sprints.find(
    (sprint) => scopedThreadKey(refOf(sprint)) === props.openThreadKey,
  );
  const panelOpen = useBotThreadsPanelOpen(owner ? refOf(owner) : null);
  const panelChild = useBotThreadsOpenChild(props.openThreadKey ?? "");
  const expiredThrough = useNowAfter(previous.nextExpiry);
  const { lists, visibleUntil, nextExpiry } = sprintThreadLists(
    props.sprints,
    props.threads,
    localVisits,
    props.openThreadKey,
    choices,
    previous.visibleUntil,
    expiredThrough,
    panelOpen ? panelChild : null,
    props.rename?.key,
  );
  if (!shallow(previous.visibleUntil, visibleUntil) || previous.nextExpiry !== nextExpiry) {
    setPrevious({ visibleUntil, nextExpiry });
  }
  const choose: Choose = (key, pinned) => {
    setChoices((current) => {
      // Older clients also stored "hidden". Keep only pins on the next write.
      const next = Object.fromEntries(
        Object.entries(current).filter(([, value]) => value === "pinned"),
      );
      if (pinned) next[key] = "pinned";
      else delete next[key];
      return next;
    });
  };
  if (props.foldedRows !== null) return props.foldedRows;
  return props.sprints.map((sprint, index) => {
    const key = scopedThreadKey(refOf(sprint));
    return (
      <SprintWithThreads
        key={key}
        choose={choose}
        sprint={sprint}
        rows={lists.get(key) ?? []}
        collapsed={collapsed.has(key)}
        onToggle={toggle}
        hasNextProject={index + 1 < props.sprints.length}
        compact={props.compact}
        showProviderIcons={props.showProviderIcons}
        rowSize={props.rowSize}
        revealRef={props.revealRef}
        activeProjectKey={props.activeProjectKey}
        activeThreadKey={props.activeThreadKey}
        rename={props.rename}
        onContextMenu={props.onContextMenu}
        onOpen={props.onOpen}
        renderPullRequest={props.renderPullRequest}
        renderSprint={props.renderSprint}
      />
    );
  });
}

function SprintWithThreads(
  props: ListProps & {
    readonly choose: Choose;
    readonly sprint: EnvironmentThreadShell;
    readonly rows: readonly SprintThreadRow[];
    readonly collapsed: boolean;
    readonly onToggle: (key: string) => void;
    readonly hasNextProject: boolean;
  },
) {
  const gt = useGT();
  const { sprint, rows, collapsed } = props;
  const tile = useSprintTileDrawn(sprint);
  const key = scopedThreadKey(refOf(sprint));
  const { listeners, itemProps, dragClass } = useSprintSortable(key);
  const active = props.activeThreadKey;
  const childActive =
    !collapsed && rows.some(({ thread }) => scopedThreadKey(refOf(thread)) === active);
  const { onToggle } = props;
  const childrenVisible = !collapsed && rows.length > 0;
  const groupActive = childrenVisible && props.activeProjectKey === key && !childActive;
  const header = props.renderSprint(sprint, {
    dragListeners: listeners,
    tile: (
      <SprintTileMark tile={tile} monogram={projectMonogram(sprint.title)} size={TILE_HEIGHT} />
    ),
    fold: (
      <SidebarV2IconButton
        aria-expanded={!collapsed}
        aria-label={gt`Threads in ${{ name: sprint.title }}`}
        onClick={(event) => {
          event.stopPropagation();
          onToggle(key);
        }}
      >
        <SidebarV2SectionCaret className="size-3.5" collapsed={collapsed} />
      </SidebarV2IconButton>
    ),
    childActive,
    childrenVisible,
    groupActive,
  });
  return (
    <li
      data-fork-status-section=""
      data-fork-sprint-group=""
      {...itemProps}
      data-active={groupActive ? "" : undefined}
      className={cn(
        "min-w-0 list-none",
        dragClass,
        childrenVisible && props.hasNextProject && "mb-3",
      )}
    >
      <ul
        role="presentation"
        className={cn(
          "flex flex-col",
          SIDEBAR_V2_CARD_ALIGNMENT.listGap,
          groupActive && threadRowOpenSurfaceClassName("card"),
          // Match insetHover in sidebarV2RowPolicy and the nested radius in theme.custom.palettes.
          groupActive && "-mb-0.5 pb-0.5",
        )}
      >
        {header}
        {childrenVisible ? (
          <SprintChildren
            choose={props.choose}
            host={refOf(sprint)}
            rows={rows}
            groupActive={groupActive}
            compact={props.compact}
            showProviderIcons={props.showProviderIcons}
            rowSize={props.rowSize}
            revealRef={props.revealRef}
            activeThreadKey={active}
            rename={props.rename}
            onContextMenu={props.onContextMenu}
            onOpen={props.onOpen}
            renderPullRequest={props.renderPullRequest}
          />
        ) : null}
      </ul>
    </li>
  );
}

function SprintChildren(
  props: Omit<ListProps, "activeProjectKey" | "renderSprint"> & {
    readonly choose: Choose;
    readonly host: ScopedThreadRef;
    readonly rows: readonly SprintThreadRow[];
    readonly groupActive: boolean;
  },
) {
  return (
    <li className="min-w-0 list-none">
      <ul
        data-fork-sprint-children=""
        className={cn("flex flex-col", SIDEBAR_V2_CARD_ALIGNMENT.listGap)}
      >
        {props.rows.map((row) => {
          const { thread } = row;
          const key = scopedThreadKey(refOf(thread));
          const active = key === props.activeThreadKey;
          return (
            <li
              key={key}
              data-active={active ? "" : undefined}
              className={cn("min-w-0 list-none [content-visibility:auto]", props.rowSize)}
              ref={active ? (row) => props.revealRef(row, scopedThreadKey(props.host)) : undefined}
            >
              <SprintChild
                {...row}
                choose={props.choose}
                compact={props.compact}
                showProviderIcons={props.showProviderIcons}
                groupActive={props.groupActive}
                active={active}
                rename={props.rename}
                onContextMenu={props.onContextMenu}
                onOpen={props.onOpen}
                renderPullRequest={props.renderPullRequest}
              />
            </li>
          );
        })}
      </ul>
    </li>
  );
}

function SprintChild(
  props: Pick<
    ListProps,
    "rename" | "onContextMenu" | "compact" | "showProviderIcons" | "onOpen" | "renderPullRequest"
  > &
    SprintThreadRow & {
      readonly choose: Choose;
      readonly groupActive: boolean;
      readonly active: boolean;
    },
) {
  const { thread } = props;
  const ref = refOf(thread);
  const model = useForkThreadModel(thread);
  const project = useProject(
    props.compact ? null : scopeProjectRef(thread.environmentId, thread.projectId),
  );
  const recedes = threadCardTitleRecedes({
    ...threadCardRecedeStatus(props.topStatus),
    isActive: props.active,
    isSelected: false,
  });
  const key = scopedThreadKey(ref);
  const machine = useThreadMachine(ref.environmentId);
  const pr = useThreadDisplayedPullRequest(ref.environmentId, thread);
  const prefetch = useThreadIntentPrefetch(ref);
  const editor = props.rename?.key === key ? props.rename : null;
  const capabilities = useServerConfigs().get(thread.environmentId)?.environment.capabilities;
  const canTriage = !useEnvironmentScopeDenied(thread.environmentId, AuthOrchestrationOperateScope);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const wakeClock = useSnoozeWakeClock([thread]);
  const snoozeGateNow = useSnoozeGateNow(thread);
  const row: ProjectChildMenu = {
    isPinned: props.pinned,
    isSettled: thread.settledOverride === "settled",
    isSnoozed: effectiveSnoozed(thread, { now: new Date(wakeClock).toISOString() }),
    settlement: capabilities?.threadSettlement === true,
    snooze: capabilities?.threadSnooze === true,
    setPinned: (pinned) => props.choose(key, pinned),
  };
  const meta = props.compact ? null : (
    <span
      data-fork-thread-card-meta=""
      className="flex h-sidebar-16 min-w-0 items-center gap-2 text-sidebar-label text-muted-foreground"
    >
      <ThreadCardProjectModel
        projectTitle={project?.title ?? null}
        projectTitleHidden={false}
        modelLabel={model.label}
      />
    </span>
  );
  const hover = useSidebarRowHoverCard(
    {
      render: () =>
        machine ? (
          <>
            {thread.title}
            <div className="flex text-sidebar-label">
              <ThreadMachineLabel machine={machine} mode="wrap" />
            </div>
          </>
        ) : (
          thread.title
        ),
      onOpenSplitPair: props.groupActive,
    },
    editor !== null,
  );
  return (
    <div
      data-fork-thread-row=""
      className={cn(
        threadRowSurfaceClassName({
          isActive: props.active,
          isSelected: false,
          insetHover: props.groupActive,
          recedes,
          shape: threadRowShape({ variant: "card", compact: props.compact }),
        }),
        "flex items-center",
        machine && "@container/thread",
      )}
      {...mergeProps<"div">(prefetch, hover ?? {})}
      onContextMenu={(event) => {
        if (event.target instanceof HTMLInputElement) return;
        event.preventDefault();
        props.onContextMenu(
          ref,
          { x: event.clientX, y: event.clientY },
          contextMenuSourceOf(event),
          row,
        );
      }}
      onKeyDown={openContextMenuFromKeyboard}
      aria-current={props.active ? "page" : undefined}
    >
      <span
        className={cn(
          "relative z-10 flex min-w-0 flex-1 items-center",
          SIDEBAR_V2_CARD_ALIGNMENT.cardPad,
          SIDEBAR_V2_CARD_ALIGNMENT.trailingGap,
          props.topStatus ? SIDEBAR_V2_TRAILING_OFFSET.threadCardEnd : PROJECT_ROW_OFFSET.titleEnd,
          props.compact
            ? SIDEBAR_V2_CARD_ALIGNMENT.compactCardPadY
            : SIDEBAR_V2_CARD_ALIGNMENT.cardPadY,
        )}
      >
        {editor ? (
          <span
            className={cn(
              "flex min-w-0 flex-1 flex-col",
              SIDEBAR_V2_CARD_ALIGNMENT.threadCardRowGap,
            )}
          >
            <span className="flex h-sidebar-18">
              <ThreadRenameInput
                className={cn(
                  THREAD_TITLE_TYPE,
                  "min-h-0 border border-input ring-0 focus:border-foreground focus:ring-0",
                )}
                title={editor.title}
                onTitleChange={editor.onTitleChange}
                onCommit={() => editor.onCommit(ref, editor.title)}
                onCancel={editor.onCancel}
              />
            </span>
            {meta}
          </span>
        ) : (
          <button
            type="button"
            className={cn(
              "@container/title flex min-w-0 flex-1 cursor-pointer items-center text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
              SIDEBAR_V2_CARD_ALIGNMENT.trailingGap,
            )}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              props.onOpen(ref);
            }}
          >
            {props.showProviderIcons ? (
              <span className="flex h-3 w-4 shrink-0 items-center justify-center @max-[6rem]/title:hidden">
                <ForkThreadProviderMark provider={model} size="md" />
              </span>
            ) : null}
            <span
              className={cn(
                "flex min-w-0 flex-1 flex-col",
                SIDEBAR_V2_CARD_ALIGNMENT.threadCardRowGap,
              )}
            >
              <span className={cn("h-sidebar-18", threadCardTitleClassName({ recedes }))}>
                {thread.title}
              </span>
              {meta}
            </span>
            {machine ? (
              <span className="inline-flex shrink-0 @max-[4rem]/title:sr-only">
                <ThreadMachineLabel machine={machine} mode="fit" />
              </span>
            ) : null}
          </button>
        )}
        {pr.badge || pr.number !== undefined ? props.renderPullRequest(thread, pr) : null}
        <span
          className={cn(
            "relative flex shrink-0 items-center",
            !props.pinned && PROJECT_ROW_OFFSET.collapsedActions,
          )}
        >
          <BotThreadRowTrailingView
            layout="sidebar-row"
            pinned={row.isPinned}
            environmentId={thread.environmentId}
            timestampFormat={timestampFormat}
            actions={{
              pin: !row.isPinned,
              unpin: row.isPinned,
              settle: canTriage && row.settlement && !row.isSettled,
              unsettle: canTriage && row.settlement && row.isSettled,
              snooze:
                canTriage &&
                row.snooze &&
                !row.isSnoozed &&
                canSnooze(thread, { now: snoozeGateNow }),
              wake: canTriage && row.snooze && row.isSnoozed,
            }}
            onAction={(action) => {
              if (action === "pin" || action === "unpin") row.setPinned(action === "pin");
              else sidebarThreadActions()?.[action](ref);
            }}
            onSnooze={(preset) => sidebarThreadActions()?.snooze(ref, preset)}
          />
        </span>
        {props.topStatus ? (
          <span
            className={cn(
              "pointer-events-none flex shrink-0 items-center justify-center overflow-hidden",
              SIDEBAR_V2_CARD_ALIGNMENT.statusBox,
              SIDEBAR_V2_TRAILING_OFFSET.threadCardStatus,
            )}
          >
            <SidebarV2StatusMark status={props.topStatus} seed={key} />
          </span>
        ) : null}
      </span>
    </div>
  );
}
