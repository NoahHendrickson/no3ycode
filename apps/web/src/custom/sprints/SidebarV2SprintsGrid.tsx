/**
 * The sidebar's Projects as a grid of tiles — see `.fork/customizations.yaml#fork-sprints-grid`.
 * Each tile wears its card's status at the top-right corner, cut out of the tile.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  SPRINT_TILE_ASPECT,
  sprintGridBadge,
  sprintGridCutoutHole,
  type SprintGridPill,
  type SprintTileDrawn,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import type { MouseEvent as ReactMouseEvent } from "react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { contextMenuSourceOf } from "~/contextMenuSource";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";
import { useThreadSelectionStore } from "~/threadSelectionStore";
import { useUiStateStore } from "~/uiStateStore";
import { useThreadIntentPrefetch } from "~/components/sidebar/useThreadIntentPrefetch";

import { type BotWork, botWorkStatusText, withBotWorkAttention } from "../bots/botWork";
import {
  resolveSidebarV2CardStatus,
  type SidebarV2CardStatusKind,
  type SidebarV2CardTopStatus,
} from "../sidebarV2CardStatus";
import { OptionCheckboxItem } from "../SidebarV2ChromeRows";
import { SidebarV2StatusMark, type SidebarV2TopStatusMark } from "../SidebarV2StatusIndicator";
import { PROJECT_TILES, type ProjectTileSize, useProjectTileSize } from "./projectTileSize";
import { useSprintTileDrawn, SprintTileMark } from "./SprintTile";
import { useSprintSortable } from "./sidebarSprintOrder";

const SPRINTS_GRID_STORAGE_KEY = "t3code:fork:sidebar-v2-sprints-grid:v1";

/** Whether the Projects section shows tiles instead of cards; per device, like Compact cards. */
export function useSidebarV2SprintsGrid(): [boolean, (value: boolean) => void] {
  return useLocalStorage(SPRINTS_GRID_STORAGE_KEY, false, Schema.Boolean);
}

/** The Projects View settings menu item, under Compact cards. */
export function SidebarV2SprintsGridMenuItem(props: {
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
}) {
  const gt = useGT();
  return (
    <OptionCheckboxItem
      checked={props.checked}
      onCheckedChange={props.onCheckedChange}
      testId="sidebar-v2-sprints-grid-toggle"
    >
      {gt({ context: "sidebar view setting" })`Show as grid`}
    </OptionCheckboxItem>
  );
}

/** A cell's room above and below its tile, together. */
const CELL_ROOM = 18;
/** The least a cell is wider than its tile, so an indicator clears the next tile. */
const INDICATOR_ROOM = 6;
/** Room around the tile for its outer edge shadow, inside the masked box. */
const EDGE = 2;
/** Where an indicator centres: this far in from the tile's right edge and down from its top. A small
    tile's mark sits closer to that corner, so the indicator moves out and cuts no more of it. */
const INDICATOR = { x: 0.5, y: 2.5 };
const SMALL_INDICATOR = { x: -1.5, y: 0.5 };
/** The clear gap cut from the tile around an indicator. */
const GAP = 2;

/** What a tile wears at its top-right corner, or null when idle. */
export type SprintGridTileIndicator =
  | SprintGridPill
  | { readonly kind: "mark"; readonly mark: SidebarV2TopStatusMark }
  | null;

function sprintGridTileIndicator(
  kind: SidebarV2CardStatusKind | null,
  topStatus: SidebarV2CardTopStatus,
  count: number,
): SprintGridTileIndicator {
  const badge = sprintGridBadge(kind === "action" ? "input" : kind, count);
  if (badge?.kind !== "mark") return badge;
  return topStatus === null ? null : { kind: "mark", mark: topStatus };
}

function pillWidth(text: string): number {
  return Math.max(13, 7 + text.length * 5.5);
}

/** The tile's mask: everything but a rounded hole, `GAP` wider than the indicator, under it. It
    shows whatever is behind the sidebar through the gap, Liquid Glass included. */
function cutoutMask(
  indicator: Exclude<SprintGridTileIndicator, null>,
  tile: { readonly width: number; readonly height: number },
  center: { readonly x: number; readonly y: number },
): string {
  const width = tile.width + EDGE * 2;
  const height = tile.height + EDGE * 2;
  const [w, h] =
    indicator.kind === "pill"
      ? [pillWidth(indicator.text), 13]
      : indicator.mark.mark === "dot"
        ? [12, 12]
        : [15, 15];
  const hole = sprintGridCutoutHole({
    center,
    shape: { width: w, height: h },
    gap: GAP,
    edge: EDGE,
  });
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'><mask id='m'><rect width='${width}' height='${height}' fill='white'/><rect x='${hole.x}' y='${hole.y}' width='${hole.width}' height='${hole.height}' rx='${hole.rx}' fill='black'/></mask><rect width='${width}' height='${height}' mask='url(%23m)'/></svg>`;
  return `url("data:image/svg+xml,${svg}")`;
}

/** A project's grid tile as drawn: its tile, its corner indicator, and its name and status in a
    tooltip. An idle tile dims until hovered, focused, open or selected. */
export function SprintGridTileView(props: {
  readonly tile: SprintTileDrawn;
  readonly title: string;
  readonly size: ProjectTileSize;
  readonly indicator: SprintGridTileIndicator;
  readonly statusText: string | null;
  /** The open project. */
  readonly current: boolean;
  /** In the multi-selection. */
  readonly selected: boolean;
  /** The working mark's phase. */
  readonly seed: string;
  readonly testId?: string;
  readonly buttonRef?: ((button: HTMLButtonElement | null) => (() => void) | undefined) | undefined;
  readonly prefetch?: ReturnType<typeof useThreadIntentPrefetch>;
  readonly onClick: (event: ReactMouseEvent) => void;
  readonly onContextMenu: (event: ReactMouseEvent) => void;
}) {
  const { indicator, statusText, buttonRef } = props;
  const height = PROJECT_TILES[props.size].grid;
  const width = height * SPRINT_TILE_ASPECT;
  const inset = props.size === "small" ? SMALL_INDICATOR : INDICATOR;
  const center = { x: width - inset.x, y: inset.y };
  const mask = indicator === null ? undefined : cutoutMask(indicator, { width, height }, center);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            ref={buttonRef}
            type="button"
            data-testid={props.testId}
            data-fork-sprint-grid-tile=""
            aria-current={props.current ? "page" : undefined}
            aria-label={statusText === null ? props.title : `${props.title}, ${statusText}`}
            className={cn(
              "group/sprint-tile flex min-w-0 flex-1 cursor-pointer items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              props.current
                ? "bg-sidebar-row-active"
                : props.selected
                  ? "bg-sidebar-row-selected"
                  : "hover:bg-sidebar-row-hover",
            )}
            style={{ height: height + CELL_ROOM }}
            onPointerEnter={props.prefetch?.onPointerEnter}
            onPointerLeave={props.prefetch?.onPointerLeave}
            onPointerDown={props.prefetch?.onPointerDown}
            onClick={props.onClick}
            onContextMenu={props.onContextMenu}
          />
        }
      >
        <span className="relative flex" style={{ width, height }}>
          <span
            className={cn(
              "flex",
              indicator === null &&
                !props.current &&
                !props.selected &&
                "opacity-55 saturate-50 group-hover/sprint-tile:opacity-100 group-hover/sprint-tile:saturate-100 group-focus-visible/sprint-tile:opacity-100 group-focus-visible/sprint-tile:saturate-100",
            )}
            style={{ margin: -EDGE, padding: EDGE, maskImage: mask, WebkitMaskImage: mask }}
          >
            <SprintTileMark
              tile={props.tile}
              monogram={projectMonogram(props.title)}
              size={height}
            />
          </span>
          {indicator === null ? null : (
            <span
              aria-hidden
              className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center"
              style={{ left: center.x, top: center.y }}
            >
              {indicator.kind === "pill" ? (
                <span
                  className={cn(
                    "flex h-3.25 items-center justify-center rounded-full font-bold text-4xs leading-none tabular-nums",
                    indicator.tone === "approval"
                      ? "bg-sidebar-v2-status-approval text-black"
                      : "bg-sidebar-v2-status-failed text-white",
                  )}
                  style={{ width: pillWidth(indicator.text) }}
                >
                  {indicator.text}
                </span>
              ) : (
                // A dot draws 10px; at 1.2 it matches the 12px the cutout leaves it.
                <span className={cn("flex", indicator.mark.mark === "dot" && "scale-120")}>
                  <SidebarV2StatusMark status={indicator.mark} seed={props.seed} />
                </span>
              )}
            </span>
          )}
        </span>
      </TooltipTrigger>
      <TooltipPopup side="bottom">
        <span className="flex flex-col">
          <span className="font-medium">{props.title}</span>
          {statusText === null ? null : <span className="opacity-70">{statusText}</span>}
        </span>
      </TooltipPopup>
    </Tooltip>
  );
}

function SprintGridTile(props: {
  readonly sprint: EnvironmentThreadShell;
  readonly size: ProjectTileSize;
  readonly botWork: BotWork | null;
  readonly now: string;
  readonly isActive: boolean;
  readonly revealRef: (row: HTMLElement, threadKey: string) => (() => void) | undefined;
  readonly onThreadClick: (event: ReactMouseEvent, threadRef: ScopedThreadRef) => void;
  readonly onContextMenu: (
    threadRef: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}) {
  const { sprint } = props;
  const threadRef = scopeThreadRef(sprint.environmentId, sprint.id);
  const threadKey = scopedThreadKey(threadRef);
  const { listeners, itemProps, dragClass } = useSprintSortable(threadKey);
  const localLastVisitedAt = useUiStateStore((state) => state.threadLastVisitedAtById[threadKey]);
  const isSelected = useThreadSelectionStore((state) => state.selectedThreadKeys.has(threadKey));
  const tile = useSprintTileDrawn(sprint);
  const prefetch = useThreadIntentPrefetch(threadRef);
  const { kind, topStatus, botWork } = withBotWorkAttention(
    resolveSidebarV2CardStatus(sprint, {
      lastVisitedAt: resolveThreadLastVisitedAt(sprint.lastVisitedAt, localLastVisitedAt),
      wokeAt: threadWokeAt(sprint, { now: props.now }),
    }),
    props.botWork,
  );
  const indicator = sprintGridTileIndicator(kind, topStatus, botWork?.count ?? 1);
  return (
    <li {...itemProps} {...listeners} className={cn("flex min-w-0", dragClass)}>
      <SprintGridTileView
        tile={tile}
        title={sprint.title}
        size={props.size}
        indicator={indicator}
        statusText={botWork !== null ? botWorkStatusText(botWork) : (topStatus?.label ?? null)}
        current={props.isActive}
        selected={isSelected}
        prefetch={prefetch}
        seed={threadKey}
        testId={`sidebar-v2-sprint-tile-${sprint.id}`}
        buttonRef={
          props.isActive
            ? (button) => (button === null ? undefined : props.revealRef(button, threadKey))
            : undefined
        }
        onClick={(event) => props.onThreadClick(event, threadRef)}
        onContextMenu={(event) => {
          event.preventDefault();
          props.onContextMenu(
            threadRef,
            { x: event.clientX, y: event.clientY },
            contextMenuSourceOf(event),
          );
        }}
      />
    </li>
  );
}

export function SidebarV2SprintsGrid(props: {
  readonly sprints: ReadonlyArray<EnvironmentThreadShell>;
  readonly botWorkByKey: ReadonlyMap<string, BotWork>;
  readonly now: string;
  readonly activeThreadKey: string | null;
  /** Scrolls the open project's tile into view, as the cards do. */
  readonly revealRef: (row: HTMLElement, threadKey: string) => (() => void) | undefined;
  readonly onThreadClick: (event: ReactMouseEvent, threadRef: ScopedThreadRef) => void;
  readonly onContextMenu: (
    threadRef: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}) {
  const [size] = useProjectTileSize();
  if (props.sprints.length === 0) return null;
  const minCell = PROJECT_TILES[size].grid * SPRINT_TILE_ASPECT + INDICATOR_ROOM;
  return (
    <li data-fork-sprints-grid="">
      {/* Four across: a wider sidebar widens each tile's hover and selected wash. Only large tiles in
          a narrowed sidebar wrap to three. 7px is the three gaps and a pixel against rounding. */}
      <ul
        className="grid list-none p-0"
        style={{
          gap: 2,
          gridTemplateColumns: `repeat(auto-fill, minmax(max(${minCell}px, (100% - 7px) / 4), 1fr))`,
        }}
      >
        {props.sprints.map((sprint) => {
          const threadKey = scopedThreadKey(scopeThreadRef(sprint.environmentId, sprint.id));
          return (
            <SprintGridTile
              key={threadKey}
              sprint={sprint}
              size={size}
              botWork={props.botWorkByKey.get(threadKey) ?? null}
              now={props.now}
              isActive={props.activeThreadKey === threadKey}
              revealRef={props.revealRef}
              onThreadClick={props.onThreadClick}
              onContextMenu={props.onContextMenu}
            />
          );
        })}
      </ul>
    </li>
  );
}
