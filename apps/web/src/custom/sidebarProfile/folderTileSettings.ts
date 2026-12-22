import * as Schema from "effect/Schema";

import { useLocalStorage } from "~/hooks/useLocalStorage";

const FolderTileSize = Schema.Literals(["small", "medium", "large"]);
export type FolderTileSize = typeof FolderTileSize.Type;

const FolderTileRows = Schema.Literals(["1", "2", "3", "all"]);
export type FolderTileRows = typeof FolderTileRows.Type;

/** Both per device, like the profile itself; the profile menu sets them. */
export function useFolderTileSize() {
  return useLocalStorage<FolderTileSize, FolderTileSize>(
    "t3code:fork:sidebar-folder-tile-size:v1",
    "medium",
    FolderTileSize,
  );
}

/** The rows of tiles shown before More. */
export function useFolderTileRows() {
  return useLocalStorage<FolderTileRows, FolderTileRows>(
    "t3code:fork:sidebar-folder-tile-rows:v1",
    "2",
    FolderTileRows,
  );
}
