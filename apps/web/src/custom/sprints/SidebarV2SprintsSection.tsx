/**
 * The sidebar's Sprints section — see `.fork/customizations.yaml#fork-sprints`. A status
 * section header folds it (SidebarV2ListSection). Its cards are ordinary thread cards, its
 * children.
 */
import {
  closestCenter,
  DndContext,
  pointerWithin,
  PointerSensor,
  type SensorProps,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToFirstScrollableAncestor, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  rectSortingStrategy,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { useState, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItemIndicator,
  MenuGroup,
  MenuGroupLabel,
  MenuSeparator,
} from "~/components/ui/menu";

import { isSplitDragSurface, watchSplitPress } from "../splitThreads/splitThreadDrag";
import { SidebarChromeButton, SidebarChromeRadioItem } from "../SidebarChromeButton";
import {
  moveSidebarSprint,
  orderSidebarSprints,
  SprintSort,
  sprintKey,
} from "./sidebarSprintOrder";
import { FolderIcon, ListFilterIcon } from "../icons/lucide-hugeicons";
import { OptionCheckboxItem } from "../SidebarV2ChromeRows";
import { SidebarV2ListSection } from "../SidebarV2ListSection";
import {
  sidebarV2ProjectSectionCollision,
  useSidebarV2CollapsedKeys,
} from "../sidebarV2ProjectGrouping";
import type {
  SidebarV2SectionMarkReadSlot,
  SidebarV2SectionTrailing,
} from "../SidebarV2StatusSectionHeader";
import { PROJECT_TILES, projectRowsStyle, useProjectTileSize } from "./projectTileSize";
import { SprintTile } from "./SprintTile";

const isKey = (key: string): key is string => key.length > 0;
const ManualOrder = Schema.Array(Schema.String);

export function useSidebarSprints(
  sprints: readonly EnvironmentThreadShell[],
  threads: readonly EnvironmentThreadShell[],
) {
  const [sort, setSort] = useLocalStorage(
    "t3code:fork:sidebar-v2-sprint-sort:v1",
    "manual",
    SprintSort,
  );
  const [manual, setManual] = useLocalStorage(
    "t3code:fork:sidebar-v2-sprint-order:v1",
    [],
    ManualOrder,
  );
  const [hidden, toggle] = useSidebarV2CollapsedKeys(
    "t3code:fork:sidebar-v2-hidden-sprints:v1",
    isKey,
  );
  const ordered = orderSidebarSprints(sprints, threads, sort, manual);
  const shownSprints = ordered.filter((sprint) => !hidden.has(sprintKey(sprint)));
  const reorder = (activeId: string, overId: string) => {
    // Missing keys may be archived or temporarily offline. Retain their slots on purpose.
    const order = new Set([...manual, ...sprints.map(sprintKey)]);
    const moved = moveSidebarSprint(order, shownSprints.map(sprintKey), activeId, overId);
    if (moved) setManual(moved);
  };
  const renderFilter: SidebarV2SectionTrailing = (onOpenChange) => (
    <SprintFilterMenu
      sort={sort}
      onSortChange={setSort}
      sprints={sprints}
      hidden={hidden}
      onToggleHidden={toggle}
      onOpenChange={onOpenChange}
    />
  );
  return { shownSprints, sort, reorder, renderFilter };
}

function SprintFilterMenu(props: {
  readonly sort: typeof SprintSort.Type;
  readonly onSortChange: (sort: typeof SprintSort.Type) => void;
  readonly sprints: readonly EnvironmentThreadShell[];
  readonly hidden: ReadonlySet<string>;
  readonly onToggleHidden: (key: string) => void;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const gt = useGT();
  const label = gt`Sort and filter projects`;
  const labels = {
    manual: gt`Manual`,
    recent: gt`Recent activity`,
    alphabetical: gt`Alphabetical`,
  };
  return (
    <Menu onOpenChange={props.onOpenChange}>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <SidebarChromeButton
                  shape="icon"
                  type="button"
                  aria-label={label}
                  lit={props.sprints.some((sprint) => props.hidden.has(sprintKey(sprint)))}
                  data-fork-tab-trigger=""
                  data-testid="sidebar-v2-sprint-filter"
                  onClick={(event) => event.stopPropagation()}
                />
              }
            />
          }
        >
          <ListFilterIcon className="size-4 shrink-0" />
        </TooltipTrigger>
        <TooltipPopup side="top">{label}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="end" data-fork-tab-menu="sidebar" className="min-w-56">
        <MenuGroup>
          <MenuGroupLabel>{gt`Sort by`}</MenuGroupLabel>
          <MenuRadioGroup value={props.sort} onValueChange={props.onSortChange}>
            {SprintSort.literals.map((value) => (
              <SidebarChromeRadioItem key={value} value={value} closeOnClick>
                <span className="flex items-center justify-between">
                  {labels[value]}
                  <MenuRadioItemIndicator />
                </span>
              </SidebarChromeRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
        <MenuSeparator className="-mx-1" />
        <MenuGroup className="max-w-72">
          <MenuGroupLabel>{gt`Show in sidebar`}</MenuGroupLabel>
          {props.sprints.map((sprint) => {
            const key = sprintKey(sprint);
            return (
              <OptionCheckboxItem
                key={key}
                checked={!props.hidden.has(key)}
                onCheckedChange={() => props.onToggleHidden(key)}
                testId={`sidebar-v2-sprint-visibility-${key}`}
              >
                <span className="flex items-center gap-2">
                  <SprintTile sprint={sprint} size={16} />
                  <span className="truncate">{sprint.title}</span>
                </span>
              </OptionCheckboxItem>
            );
          })}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

const DRAG_DISTANCE = 6;

class ProjectCardSensor {
  static activators = [
    {
      eventName: "onPointerDown" as const,
      handler: (event: ReactPointerEvent<HTMLElement>) =>
        event.isPrimary && event.button === 0 && !event.ctrlKey && isSplitDragSurface(event),
    },
  ];
  autoScrollEnabled = true;

  constructor(props: SensorProps<{ onSplitChange: (splitting: boolean) => void }>) {
    const press = props.event as PointerEvent;
    const row = (press.target as Element).closest<HTMLElement>("[data-thread-item]");
    const section = row?.closest("[data-fork-sprints-row]");
    if (!row || !section) {
      props.onCancel();
      return;
    }
    const start = { x: press.clientX, y: press.clientY };
    props.onPending(props.active, { distance: DRAG_DISTANCE }, start);
    watchSplitPress(row, String(props.active), press, {
      distance: DRAG_DISTANCE,
      start: () => props.onStart(start),
      abort() {
        props.onAbort(props.active);
        props.onCancel();
      },
      move(point) {
        const { left, right, top, bottom } = section.getBoundingClientRect();
        const outside =
          press.pointerType === "mouse" &&
          (point.x < left || point.x > right || point.y < top || point.y > bottom);
        props.options.onSplitChange(outside);
        if (!outside) props.onMove(point);
        return !outside;
      },
      finish(point) {
        props.options.onSplitChange(false);
        if (!point) return props.onCancel();
        // A quick release can beat the last pointermove commit.
        flushSync(() => props.onMove(point));
        props.onEnd();
      },
    });
  }
}

/** The tile on a project's own row, at the size picked in View settings. */
export function SidebarSprintTile(props: { readonly sprint: EnvironmentThreadShell }) {
  const [tileSize] = useProjectTileSize();
  return <SprintTile sprint={props.sprint} size={PROJECT_TILES[tileSize].card.tile} />;
}

export function SidebarV2SprintsSection(props: {
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  readonly view: ReturnType<typeof useSidebarSprints>;
  readonly grid: boolean;
  readonly renderTrailing?: SidebarV2SectionTrailing | undefined;
  readonly renderMarkRead?: SidebarV2SectionMarkReadSlot | undefined;
  readonly children: ReactNode;
}) {
  const { shownSprints, sort, reorder, renderFilter } = props.view;
  const [tileSize] = useProjectTileSize();
  const [splitting, setSplitting] = useState(false);
  const listSensor = useSensor(ProjectCardSensor, { onSplitChange: setSplitting });
  const gridSensor = useSensor(PointerSensor, {
    activationConstraint: { distance: DRAG_DISTANCE },
  });
  const sensors = useSensors(props.grid ? gridSensor : listSensor);
  return (
    <SidebarV2ListSection
      data-fork-sprints-row=""
      style={projectRowsStyle(tileSize)}
      label="Projects"
      icon={FolderIcon}
      testId="sidebar-v2-sprints-section-toggle"
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      renderTrailing={(onOpenChange) => (
        <>
          {renderFilter(onOpenChange)}
          {props.renderTrailing?.(onOpenChange)}
        </>
      )}
      renderMarkRead={props.renderMarkRead}
      followsSection={false}
    >
      <DndContext
        sensors={sensors}
        autoScroll={!splitting}
        collisionDetection={(args) => {
          if (splitting) return [];
          // The gap below an expanded group belongs to that group, right up to the next header.
          if (!props.grid) return sidebarV2ProjectSectionCollision(args);
          const hit = pointerWithin(args);
          return hit.length ? hit : closestCenter(args);
        }}
        modifiers={
          props.grid
            ? [restrictToFirstScrollableAncestor]
            : [restrictToVerticalAxis, restrictToFirstScrollableAncestor]
        }
        onDragEnd={({ active, over }) => {
          if (over) reorder(String(active.id), String(over.id));
        }}
      >
        <SortableContext
          items={shownSprints.map(sprintKey)}
          disabled={sort !== "manual" || props.collapsed || shownSprints.length < 2}
          strategy={props.grid ? rectSortingStrategy : verticalListSortingStrategy}
        >
          {props.children}
        </SortableContext>
      </DndContext>
    </SidebarV2ListSection>
  );
}
