import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import { SPRINT_TILE_ASPECT } from "@t3tools/client-runtime/fork-sprint-tile";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import { useGT } from "gt-react";
import type { ReactNode } from "react";

import { useThreadIntentPrefetch } from "~/components/sidebar/useThreadIntentPrefetch";
import { cn } from "~/lib/utils";
import { useUiStateStore } from "~/uiStateStore";

import { openSidebarThreadMenu } from "../sidebarActionsBridge";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { useForkThreadProvider } from "../forkThreadModel";
import { SidebarChromeButton } from "../SidebarChromeButton";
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
  readonly childActive: boolean;
}

interface ListProps {
  readonly activeThreadKey: string | null;
  readonly revealRef: (row: HTMLElement | null, key: string) => (() => void) | undefined;
  readonly onOpen: (ref: ScopedThreadRef) => void;
  readonly compact: boolean;
  readonly renderSprint: (sprint: EnvironmentThreadShell, details: SprintListDetails) => ReactNode;
}

interface SprintThreadRow {
  readonly thread: EnvironmentThreadShell;
  readonly topStatus: SidebarV2CardTopStatus;
}

export function sprintThreadLists(
  sprints: readonly EnvironmentThreadShell[],
  threads: readonly EnvironmentThreadShell[],
  localVisits: Readonly<Record<string, string>>,
) {
  const lists = new Map<string, SprintThreadRow[]>();
  for (const sprint of sprints) lists.set(scopedThreadKey(refOf(sprint)), []);
  for (const thread of threads) {
    if (thread.archivedAt !== null) continue;
    const parent = threadParentOf(thread);
    if (parent === null) continue;
    const rows = lists.get(scopedThreadKey(parent));
    if (!rows) continue;
    const { kind, topStatus } = sidebarV2CardStatusFor(thread, localVisits, null);
    if (sidebarV2StatusBucketForKind(kind) !== "idle") rows.push({ thread, topStatus });
  }
  for (const rows of lists.values()) {
    rows.sort(({ thread: a }, { thread: b }) =>
      (b.latestUserMessageAt ?? b.updatedAt).localeCompare(a.latestUserMessageAt ?? a.updatedAt),
    );
  }
  return lists;
}

export function SidebarV2SprintList(
  props: ListProps & {
    readonly sprints: readonly EnvironmentThreadShell[];
    readonly threads: readonly EnvironmentThreadShell[];
  },
) {
  const [collapsed, toggle] = useSidebarV2CollapsedKeys(
    "t3code:fork:sidebar-v2-folded-sprints:v1",
    isKey,
  );
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const lists = sprintThreadLists(props.sprints, props.threads, localVisits);
  return props.sprints.map((sprint, index) => {
    const key = scopedThreadKey(refOf(sprint));
    return (
      <SprintWithThreads
        key={key}
        sprint={sprint}
        rows={lists.get(key) ?? []}
        collapsed={collapsed.has(key)}
        onToggle={toggle}
        hasNextProject={index + 1 < props.sprints.length}
        compact={props.compact}
        revealRef={props.revealRef}
        activeThreadKey={props.activeThreadKey}
        onOpen={props.onOpen}
        renderSprint={props.renderSprint}
      />
    );
  });
}

function SprintWithThreads(
  props: ListProps & {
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
  return (
    <>
      {props.renderSprint(sprint, {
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
      })}
      {collapsed ? null : (
        <SprintChildren
          host={refOf(sprint)}
          rows={rows}
          hasNextProject={props.hasNextProject}
          compact={props.compact}
          revealRef={props.revealRef}
          activeThreadKey={active}
          onOpen={props.onOpen}
        />
      )}
    </>
  );
}

function SprintChildren(
  props: Pick<ListProps, "compact" | "onOpen" | "activeThreadKey" | "revealRef"> & {
    readonly host: ScopedThreadRef;
    readonly rows: readonly SprintThreadRow[];
    readonly hasNextProject: boolean;
  },
) {
  if (props.rows.length === 0) return null;
  return (
    <li className={cn("min-w-0 list-none", props.hasNextProject && "pb-3")}>
      <ul className="flex flex-col">
        {props.rows.map(({ thread, topStatus }) => {
          const key = scopedThreadKey(refOf(thread));
          const active = key === props.activeThreadKey;
          return (
            <li
              key={key}
              className="h-7 min-w-0 list-none [content-visibility:auto]"
              ref={active ? (row) => props.revealRef(row, scopedThreadKey(props.host)) : undefined}
            >
              <SprintChild
                thread={thread}
                topStatus={topStatus}
                compact={props.compact}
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
  props: Pick<ListProps, "compact" | "onOpen"> &
    SprintThreadRow & {
      readonly active: boolean;
    },
) {
  const { thread } = props;
  const ref = refOf(thread);
  const provider = useForkThreadProvider(thread);
  const key = scopedThreadKey(ref);
  const prefetch = useThreadIntentPrefetch(ref);
  return (
    <SidebarChromeButton
      {...prefetch}
      title={thread.title}
      aria-current={props.active ? "page" : undefined}
      isActive={props.active}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        props.onOpen(ref);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        openSidebarThreadMenu(ref, { x: event.clientX, y: event.clientY });
      }}
    >
      <span
        className={cn(
          "flex shrink-0 items-center justify-center",
          props.compact ? "-ms-1.25" : "-ms-1",
        )}
        style={{ width: TILE_HEIGHT * SPRINT_TILE_ASPECT }}
      >
        <ForkThreadProviderMark provider={provider} size="md" />
      </span>
      <span className="ms-0.5 min-w-0 flex-1 truncate text-sidebar-label">{thread.title}</span>
      <span
        className={cn(
          "flex shrink-0 items-center justify-center",
          SIDEBAR_V2_CARD_ALIGNMENT.statusBox,
          SIDEBAR_V2_TRAILING_OFFSET.chromeStatus,
        )}
      >
        <SidebarV2StatusMark status={props.topStatus} seed={key} />
      </span>
    </SidebarChromeButton>
  );
}
