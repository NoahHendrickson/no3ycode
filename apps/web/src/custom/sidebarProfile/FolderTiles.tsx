/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * The Threads profile's folder tiles — see `.fork/customizations.yaml#fork-sidebar-profiles`: one
 * per folder, each a "new agent here" button with a plus cut into its corner.
 */
import { useAtomValue } from "@effect/atom-react";
import { folderProjects, folderTileSource } from "@t3tools/client-runtime/fork-folder-tile";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { type ReactNode, useRef, useState, useSyncExternalStore } from "react";

import { ProjectFavicon } from "~/components/ProjectFavicon";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { observeResize } from "~/lib/observeResize";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

import { ChevronUpIcon, FolderIcon, MoreHorizontalIcon, PlusIcon } from "../icons/lucide-hugeicons";
import { SidebarChromeGroup } from "../SidebarChromeButton";
import { SIDEBAR_V2_CARD_ALIGNMENT_PX, sidebarV2SectionLead } from "../sidebarV2CardAlignment";
import { SprintTileMark } from "../sprints/SprintTile";
import {
  FOLDER_TILE_GAP,
  FOLDER_TILES,
  folderTileColumns,
  hasFolderTile,
  orderFolderTiles,
  visibleFolderTiles,
} from "./folderTiles.logic";
import { folderTileAtom } from "./folderTileDrawn";
import { type FolderTileSize, useFolderTileRows, useFolderTileSize } from "./folderTileSettings";

/** How far the plus reaches past the tile's corner, and the clear gap cut around it. */
const PLUS_OUTSET = 2;
const PLUS_GAP = 2.5;

/** The plus is cut from the tile rather than painted over it, so Glass shows through the gap. */
function plusMask(plus: number): string {
  const center = plus / 2 - PLUS_OUTSET;
  const hole = plus / 2 + PLUS_GAP;
  return `radial-gradient(circle at calc(100% - ${center}px) ${center}px, transparent ${hole - 0.25}px, black ${hole + 0.25}px)`;
}

function FolderGridButton(props: {
  readonly label: string;
  readonly size: FolderTileSize;
  readonly plus: boolean;
  readonly expanded?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  const { height, plus } = FOLDER_TILES[props.size];
  const mask = props.plus ? plusMask(plus) : undefined;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={props.label}
            aria-expanded={props.expanded}
            className="group/folder-tile relative flex w-full min-w-0 cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            style={{ height }}
            onClick={props.onClick}
          />
        }
      >
        <span
          className="flex min-w-0 flex-1 items-center justify-center rounded-xl bg-foreground/6 text-muted-foreground group-hover/folder-tile:bg-foreground/10"
          style={{ maskImage: mask, WebkitMaskImage: mask }}
        >
          {props.children}
        </span>
        {props.plus ? (
          <span
            aria-hidden
            className="absolute flex items-center justify-center rounded-full bg-foreground/14 text-foreground"
            style={{ width: plus, height: plus, top: -PLUS_OUTSET, right: -PLUS_OUTSET }}
          >
            <PlusIcon className="size-3" />
          </span>
        ) : null}
      </TooltipTrigger>
      <TooltipPopup side="bottom">{props.label}</TooltipPopup>
    </Tooltip>
  );
}

/** One folder's tile as drawn, around its `mark`. */
export function FolderTileView(props: {
  readonly name: string;
  readonly size: FolderTileSize;
  readonly mark: ReactNode;
  readonly onClick: () => void;
}) {
  return (
    <FolderGridButton
      label={`New agent in ${props.name}`}
      size={props.size}
      plus
      onClick={props.onClick}
    >
      {props.mark}
    </FolderGridButton>
  );
}

/** The last cell while the rows picked cannot hold every folder. */
export function FolderTilesToggle(props: {
  readonly size: FolderTileSize;
  readonly expanded: boolean;
  readonly onClick: () => void;
}) {
  return (
    <FolderGridButton
      label={props.expanded ? "Show fewer folders" : "Show all folders"}
      size={props.size}
      plus={false}
      expanded={props.expanded}
      onClick={props.onClick}
    >
      {props.expanded ? (
        <ChevronUpIcon className="size-4" />
      ) : (
        <MoreHorizontalIcon className="size-4" />
      )}
    </FolderGridButton>
  );
}

/** The folder's icon as Settings draws it, in no tile of its own. */
function BareFolderIcon(props: { readonly folder: SidebarProjectSnapshot; readonly size: number }) {
  return (
    <span className="flex" style={{ width: props.size, height: props.size }}>
      <ProjectFavicon project={props.folder} className="size-full" fallbackIcon={FolderIcon} />
    </span>
  );
}

function AutomaticFolderMark(props: {
  readonly folder: SidebarProjectSnapshot;
  readonly projects: ReadonlyArray<EnvironmentThreadShell>;
  readonly size: number;
}) {
  const drawn = useAtomValue(
    folderTileAtom(folderTileSource(props.folder.displayName, props.folder, props.projects)),
  );
  return drawn === null ? (
    <BareFolderIcon folder={props.folder} size={props.size} />
  ) : (
    <SprintTileMark tile={drawn.tile} monogram={drawn.monogram} size={props.size} />
  );
}

/** The folder's tile, `size` px tall. */
function FolderMark(props: {
  readonly folder: SidebarProjectSnapshot;
  /** The folder's own, as `folderProjects` lists them. */
  readonly projects: ReadonlyArray<EnvironmentThreadShell>;
  readonly size: number;
}) {
  // A picked emoji, symbol or letters is not artwork, so no tile is made from it.
  return props.folder.projectIcon == null ? (
    <AutomaticFolderMark {...props} />
  ) : (
    <BareFolderIcon folder={props.folder} size={props.size} />
  );
}

/** The tile heading a folder's group in the grouped list. Null, not a component drawing nothing,
    when it has none, so the header can draw its folder icon instead. */
export function folderHeaderTile(
  folder: SidebarProjectSnapshot | null,
  projectsIn: ReturnType<typeof folderProjects>,
): ReactNode {
  return folder !== null && hasFolderTile(folder) ? (
    <FolderMark
      folder={folder}
      projects={projectsIn(folder.memberProjects)}
      size={SIDEBAR_V2_CARD_ALIGNMENT_PX.headerMarkBox}
    />
  ) : null;
}

function FolderTile(props: {
  readonly folder: SidebarProjectSnapshot;
  readonly projects: ReadonlyArray<EnvironmentThreadShell>;
  readonly size: FolderTileSize;
  readonly onStart: (projectKey: string) => void;
}) {
  const { folder } = props;
  const { mark } = FOLDER_TILES[props.size];
  return (
    <FolderTileView
      name={folder.displayName}
      size={props.size}
      mark={<FolderMark folder={folder} projects={props.projects} size={mark} />}
      onClick={() => props.onStart(folder.projectKey)}
    />
  );
}

export function FolderTiles(props: {
  readonly groups: ReadonlyArray<SidebarProjectSnapshot>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  /** The grouped folder header's plus: starts a new agent in the folder. */
  readonly onStart: (projectKey: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const folders = orderFolderTiles(props.groups, props.threads);
  const projectsIn = folderProjects(props.threads);
  const [size] = useFolderTileSize();
  const [rows] = useFolderTileRows();
  const [appliedRows, setAppliedRows] = useState(rows);
  if (rows !== appliedRows) {
    setAppliedRows(rows);
    setExpanded(false);
  }
  const [grid, setGrid] = useState<HTMLElement | null>(null);
  // Kept from the observer: the list renders often, and reading the element would force layout.
  const width = useRef<number | null>(null);
  const columns = useSyncExternalStore(
    (onChange) =>
      grid === null
        ? () => {}
        : observeResize(grid, ([entry]) => {
            width.current = entry?.contentRect.width ?? null;
            onChange();
          }),
    () => folderTileColumns(size, width.current),
  );
  const { shown, toggle } = visibleFolderTiles(folders, { rows, columns, expanded });
  return (
    <SidebarChromeGroup data-fork-folder-tiles="" className={sidebarV2SectionLead(false)}>
      <ul
        ref={setGrid}
        aria-label="New agent in a folder"
        className="grid list-none p-0"
        style={{ gap: FOLDER_TILE_GAP, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {shown.map((folder) => (
          <li key={folder.projectKey} className="flex min-w-0">
            <FolderTile
              folder={folder}
              projects={projectsIn(folder.memberProjects)}
              size={size}
              onStart={props.onStart}
            />
          </li>
        ))}
        {toggle ? (
          <li className="flex min-w-0">
            <FolderTilesToggle
              size={size}
              expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            />
          </li>
        ) : null}
      </ul>
    </SidebarChromeGroup>
  );
}
