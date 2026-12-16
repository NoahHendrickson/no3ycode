import { mergeProps } from "@base-ui/react/merge-props";
import { deadlineAfter } from "@t3tools/client-runtime/clock";
import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { type ReactNode, useEffect, useState } from "react";
import { shallow } from "zustand/shallow";

import {
  ThreadPullRequestBadgeControl,
  useThreadDisplayedPullRequest,
} from "~/components/ThreadStatusIndicators";
import { InlineButton } from "~/components/ui/button";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { useRightPanelStore } from "~/rightPanelStore";
import { ThreadMachine, useThreadMachine } from "../ThreadMachine";
import { useThreadIntentPrefetch } from "~/components/sidebar/useThreadIntentPrefetch";
import { useNowAfter } from "~/hooks/useDeadline";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";
import { useProject } from "~/state/entities";
import { useUiStateStore } from "~/uiStateStore";

import { useBotThreadsOpenChild } from "../bots/botThreadsPanelStore";
import { useBotThreadsPanelOpen } from "../bots/useBotWorkOwner";
import { EyeOffIcon } from "../icons/lucide-hugeicons";
import { ThreadRowActionCell, ThreadRowPinnedMark } from "../ThreadRowActionCell";
import { openSidebarThreadMenu } from "../sidebarActionsBridge";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { useForkThreadModel } from "../forkThreadModel";
import {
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

const TILE_HEIGHT = 22;
const refOf = (thread: EnvironmentThreadShell) => scopeThreadRef(thread.environmentId, thread.id);
const isKey = (key: string): key is string => key.length > 0;

export interface SprintListDetails {
  readonly tile: ReactNode;
  readonly fold: ReactNode;
  readonly groupActive: boolean;
  readonly childActive: boolean;
  readonly childrenVisible: boolean;
}

interface ListProps {
  readonly activeProjectKey: string | null;
  readonly activeThreadKey: string | null;
  readonly revealRef: (row: HTMLElement | null, key: string) => (() => void) | undefined;
  readonly onOpen: (ref: ScopedThreadRef, target: "thread" | "pull-request") => void;
  readonly compact: boolean;
  readonly showProviderIcons: boolean;
  readonly rowSize: string;
  readonly renderSprint: (sprint: EnvironmentThreadShell, details: SprintListDetails) => ReactNode;
}

const IDLE_GRACE_MS = 10 * 60_000;
const Choices = Schema.Record(Schema.String, Schema.Literals(["pinned", "hidden"]));
type Choices = typeof Choices.Type;
type Choose = (key: string, choice: Choices[string] | null) => void;
const NO_CHOICES: Choices = {};

interface SprintThreadRow {
  readonly pinned: boolean;
  readonly canHide: boolean;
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
  const restored: string[] = [];
  let nextExpiry = Infinity;
  const lists = new Map<string, SprintThreadRow[]>();
  for (const sprint of sprints) lists.set(scopedThreadKey(refOf(sprint)), []);
  for (const thread of threads) {
    if (thread.archivedAt !== null) continue;
    const parent = threadParentOf(thread);
    if (parent === null) continue;
    const rows = lists.get(scopedThreadKey(parent));
    if (!rows) continue;
    const { kind, topStatus } = sidebarV2CardStatusFor(thread, localVisits, null);
    const key = scopedThreadKey(refOf(thread));
    const keep = key === openKey || sidebarV2StatusBucketForKind(kind) !== "idle";
    const pinned = choices[key] === "pinned";
    if (choices[key] === "hidden") {
      if (!keep) continue;
      restored.push(key);
    }
    // An open or busy row has no deadline. Leaving either state starts one full window.
    let until = Infinity;
    if (!keep) {
      const before = previous.get(key);
      const completedAt = thread.latestRun?.completedAt;
      until =
        before === Infinity
          ? deadlineAfter(IDLE_GRACE_MS)
          : (before ?? (completedAt ? Date.parse(completedAt) + IDLE_GRACE_MS : 0));
      if (until >= expiredThrough) nextExpiry = Math.min(nextExpiry, until + 1);
      else if (!pinned) continue;
    }
    visibleUntil.set(key, until);
    rows.push({ thread, topStatus, pinned, canHide: !keep && !pinned });
  }
  for (const rows of lists.values()) {
    rows.sort(({ thread: a }, { thread: b }) =>
      (b.latestUserMessageAt ?? b.updatedAt).localeCompare(a.latestUserMessageAt ?? a.updatedAt),
    );
  }
  return { lists, visibleUntil, nextExpiry, restored };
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
  const { lists, visibleUntil, nextExpiry, restored } = sprintThreadLists(
    props.sprints,
    props.threads,
    localVisits,
    props.openThreadKey,
    choices,
    previous.visibleUntil,
    expiredThrough,
    panelOpen ? panelChild : null,
  );
  if (!shallow(previous.visibleUntil, visibleUntil) || previous.nextExpiry !== nextExpiry) {
    setPrevious({ visibleUntil, nextExpiry });
  }
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a wake clears the device's saved hide, including in other tabs
  useEffect(() => {
    if (restored.length === 0) return;
    setChoices((current) => {
      const next = { ...current };
      for (const key of restored) if (next[key] === "hidden") delete next[key];
      return next;
    });
  }, [restored, setChoices]);
  const choose: Choose = (key, choice) => {
    setChoices((current) => {
      const next = { ...current };
      if (choice === null) delete next[key];
      else next[key] = choice;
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
        onOpen={props.onOpen}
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
  const active = props.activeThreadKey;
  const childActive =
    !collapsed && rows.some(({ thread }) => scopedThreadKey(refOf(thread)) === active);
  const { onToggle } = props;
  const childrenVisible = !collapsed && rows.length > 0;
  const groupActive = childrenVisible && props.activeProjectKey === key && !childActive;
  const header = props.renderSprint(sprint, {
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
      data-active={groupActive ? "" : undefined}
      className={cn("min-w-0 list-none", childrenVisible && props.hasNextProject && "mb-3")}
    >
      <ul
        role="presentation"
        className={cn(
          "flex flex-col",
          SIDEBAR_V2_CARD_ALIGNMENT.listGap,
          groupActive && threadRowOpenSurfaceClassName("card"),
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
            onOpen={props.onOpen}
          />
        ) : null}
      </ul>
    </li>
  );
}

function SprintChildren(
  props: Pick<
    ListProps,
    "compact" | "showProviderIcons" | "rowSize" | "onOpen" | "activeThreadKey" | "revealRef"
  > & {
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
                onOpen={props.onOpen}
              />
            </li>
          );
        })}
      </ul>
    </li>
  );
}

function SprintChild(
  props: Pick<ListProps, "compact" | "showProviderIcons" | "onOpen"> &
    SprintThreadRow & {
      readonly choose: Choose;
      readonly groupActive: boolean;
      readonly active: boolean;
    },
) {
  const gt = useGT();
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
  const openPr = useOpenPrLink();
  const prefetch = useThreadIntentPrefetch(ref);
  const hover = useSidebarRowHoverCard(
    {
      render: () =>
        machine ? (
          <>
            {thread.title}
            <div className="flex text-sidebar-label">
              <ThreadMachine machine={machine} mode="name" />
            </div>
          </>
        ) : (
          thread.title
        ),
      onOpenSplitPair: props.groupActive,
    },
    false,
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
        event.preventDefault();
        openSidebarThreadMenu(ref, { x: event.clientX, y: event.clientY });
      }}
      aria-current={props.active ? "page" : undefined}
    >
      <span
        className={cn(
          "relative z-10 flex min-w-0 flex-1 items-center",
          SIDEBAR_V2_CARD_ALIGNMENT.cardPad,
          SIDEBAR_V2_CARD_ALIGNMENT.trailingGap,
          SIDEBAR_V2_TRAILING_OFFSET.threadCardEnd,
          props.compact
            ? SIDEBAR_V2_CARD_ALIGNMENT.compactCardPadY
            : SIDEBAR_V2_CARD_ALIGNMENT.cardPadY,
        )}
      >
        <button
          type="button"
          className={cn(
            "flex min-w-0 flex-1 cursor-pointer items-center text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
            SIDEBAR_V2_CARD_ALIGNMENT.trailingGap,
          )}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            props.onOpen(ref, "thread");
          }}
        >
          {props.showProviderIcons ? (
            <span className="flex h-3 w-4 shrink-0 items-center justify-center">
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
            {props.compact ? null : (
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
            )}
          </span>
          <ThreadMachine machine={machine} />
        </button>
        {pr.badge || pr.number !== undefined ? (
          <ThreadPullRequestBadgeControl
            render={
              <InlineButton
                // oxlint-disable-next-line shadcn/no-restyle -- match the sidebar card's PR number
                className="relative flex shrink-0 items-center gap-1 [&>span]:text-sidebar-meta"
                data-fork-sidebar-pr-badge
              />
            }
            badge={pr.badge}
            environmentId={thread.environmentId}
            projectId={thread.projectId}
            pullRequests={thread.pullRequests}
            number={pr.number}
            url={pr.url}
            status={pr.status}
            onOpenList={() => {
              useRightPanelStore.getState().open(ref, "pull-requests");
              props.onOpen(ref, "pull-request");
            }}
            onOpenPullRequest={(event, target) => {
              const url = target ?? pr.url;
              if (url && openPr(event, url, ref)) props.onOpen(ref, "pull-request");
            }}
          />
        ) : null}
        {props.pinned ? (
          <span className="relative inline-flex shrink-0">
            <ThreadRowPinnedMark onUnpin={() => props.choose(key, null)} />
          </span>
        ) : (
          <ThreadRowActionCell
            data-fork-thread-card-actions=""
            className="relative -my-1"
            reveal="v2-row"
            open={false}
            onPin={() => props.choose(key, "pinned")}
            snooze={null}
            onSettle={null}
          >
            {props.canHide ? (
              <SidebarV2IconButton
                aria-label={gt`Hide`}
                title={gt`Hide`}
                onClick={() => props.choose(key, "hidden")}
              >
                <EyeOffIcon className="size-3" />
              </SidebarV2IconButton>
            ) : null}
          </ThreadRowActionCell>
        )}
        <span
          className={cn(
            "pointer-events-none flex shrink-0 items-center justify-center overflow-hidden",
            SIDEBAR_V2_CARD_ALIGNMENT.statusBox,
            SIDEBAR_V2_TRAILING_OFFSET.threadCardStatus,
          )}
        >
          <SidebarV2StatusMark status={props.topStatus} seed={key} />
        </span>
      </span>
    </div>
  );
}
