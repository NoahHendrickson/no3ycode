/** The size of project tiles in the sidebar — see `.fork/customizations.yaml#fork-project-tile-size`. */
import * as Schema from "effect/Schema";

import { useLocalStorage } from "~/hooks/useLocalStorage";

const ProjectTileSize = Schema.Literals(["small", "medium", "large"]);
export type ProjectTileSize = typeof ProjectTileSize.Type;

/** Tile heights in px: on a project card, on a project that lists its threads, and in the grid.
    Grid tiles stop at 40, the widest that fits four across the default sidebar, and at 24, where
    the status cutout still clears the art. SprintTile.css sizes the rows to match. */
export const PROJECT_TILE_HEIGHTS = {
  small: { card: 18, threads: 16, grid: 24 },
  medium: { card: 26, threads: 22, grid: 30 },
  large: { card: 34, threads: 30, grid: 40 },
} as const satisfies Record<ProjectTileSize, Record<"card" | "threads" | "grid", number>>;

/** Per device, like the other Projects view settings. */
export function useProjectTileSize(): [ProjectTileSize, (size: ProjectTileSize) => void] {
  return useLocalStorage("t3code:fork:sidebar-v2-project-tile-size:v1", "medium", ProjectTileSize);
}
