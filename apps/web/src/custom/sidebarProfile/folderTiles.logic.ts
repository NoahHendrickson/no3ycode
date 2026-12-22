import { rankRecentProjectEntries } from "~/components/Sidebar.logic";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

import { orderDraftProjectEntries } from "../draftProjectPicker.logic";

export const FOLDER_TILE_COLUMNS = 4;
/** Two rows, the last cell being More while there are folders it holds back. */
const COLLAPSED_CELLS = FOLDER_TILE_COLUMNS * 2;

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
const hasTile = (group: Pick<SidebarProjectSnapshot, "isScratch">) => !group.isScratch;

export function hasFolderTiles(
  groups: ReadonlyArray<Pick<SidebarProjectSnapshot, "isScratch">>,
): boolean {
  return groups.some(hasTile);
}

/** The folders with a tile, in the folder picker's order: pinned first, then by the last message
    you sent there. */
export function orderFolderTiles<G extends FolderGroup>(
  groups: ReadonlyArray<G>,
  threads: Parameters<typeof rankRecentProjectEntries>[1],
): G[] {
  const entries = groups.filter(hasTile).map((group) => ({ group }));
  const recent = rankRecentProjectEntries(entries, threads, entries.length);
  return orderDraftProjectEntries(
    entries,
    "recent",
    recent.map((entry) => entry.group.projectKey),
  ).map((entry) => entry.group);
}

/** The tiles drawn, and whether a More or Less cell follows them. */
export function visibleFolderTiles<G>(
  folders: ReadonlyArray<G>,
  expanded: boolean,
): { readonly shown: ReadonlyArray<G>; readonly toggle: boolean } {
  if (folders.length <= COLLAPSED_CELLS) return { shown: folders, toggle: false };
  return { shown: expanded ? folders : folders.slice(0, COLLAPSED_CELLS - 1), toggle: true };
}
