import { rankRecentProjectEntries } from "~/components/Sidebar.logic";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

import { orderDraftProjectEntries } from "../draftProjectPicker.logic";
import type { FolderTileRows, FolderTileSize } from "./folderTileSettings";

/** Each size in px: a tile's height, its artwork's, its plus, and how many go across. `minWidth` is
    the narrowest tile whose plus clears its artwork; a sidebar too narrow for it fits fewer. */
export const FOLDER_TILES = {
  small: { height: 36, mark: 18, plus: 14, columns: 5, minWidth: 42 },
  medium: { height: 44, mark: 24, plus: 16, columns: 4, minWidth: 52 },
  large: { height: 60, mark: 34, plus: 18, columns: 3, minWidth: 58 },
} as const satisfies Record<FolderTileSize, unknown>;

export const FOLDER_TILE_GAP = 6;

/** How many tiles fit across a grid `width` px wide; null before it is measured. */
export function folderTileColumns(size: FolderTileSize, width: number | null): number {
  const { columns, minWidth } = FOLDER_TILES[size];
  if (width === null || width === 0) return columns;
  const fit = Math.floor((width + FOLDER_TILE_GAP) / (minWidth + FOLDER_TILE_GAP));
  return Math.min(columns, Math.max(1, fit));
}

type FolderGroup = Pick<
  SidebarProjectSnapshot,
  | "id"
  | "title"
  | "createdAt"
  | "updatedAt"
  | "projectKey"
  | "displayName"
  | "pinned"
  | "isScratch"
  | "memberProjectRefs"
>;

/** A folder has a tile; the No folder workspace does not, since New agent starts there. */
export const hasFolderTile = (group: Pick<SidebarProjectSnapshot, "isScratch">) => !group.isScratch;

export function hasFolderTiles(
  groups: ReadonlyArray<Pick<SidebarProjectSnapshot, "isScratch">>,
): boolean {
  return groups.some(hasFolderTile);
}

/** The folders with a tile, in the folder picker's order: pinned first, then by the last message
    you sent there. */
export function orderFolderTiles<G extends FolderGroup>(
  groups: ReadonlyArray<G>,
  threads: Parameters<typeof rankRecentProjectEntries>[1],
): G[] {
  const entries = groups.filter(hasFolderTile).map((group) => ({ group }));
  const recent = rankRecentProjectEntries(entries, threads, entries.length);
  return orderDraftProjectEntries(
    entries,
    "recent",
    recent.map((entry) => entry.group.projectKey),
  ).map((entry) => entry.group);
}

/** The tiles drawn, and whether a More or Less cell follows them: More takes the last cell of the
    rows picked, while they hold back a folder. */
export function visibleFolderTiles<G>(
  folders: ReadonlyArray<G>,
  options: {
    readonly rows: FolderTileRows;
    readonly columns: number;
    readonly expanded: boolean;
  },
): { readonly shown: ReadonlyArray<G>; readonly toggle: boolean } {
  const cells = options.rows === "all" ? Infinity : Number(options.rows) * options.columns;
  if (folders.length <= cells) return { shown: folders, toggle: false };
  return { shown: options.expanded ? folders : folders.slice(0, cells - 1), toggle: true };
}
