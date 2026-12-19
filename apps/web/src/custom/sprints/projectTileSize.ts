/** The size of project tiles in the sidebar — see `.fork/customizations.yaml#fork-project-tile-size`. */
import type { CSSProperties } from "react";
import * as Schema from "effect/Schema";
import { SPRINT_TILE_HEIGHT } from "@t3tools/client-runtime/fork-sprint-tile";

import { useLocalStorage } from "~/hooks/useLocalStorage";

const ProjectTileSize = Schema.Literals(["small", "medium", "large"]);
export type ProjectTileSize = typeof ProjectTileSize.Type;

/** Every size in px. `card` is a project's own row and `threads` a project that lists its threads:
    the tile's height and the title line's, which is 24 around medium's 22px tile for the hover
    buttons. `corner` is a row's radius. A grid tile stops at 40, the widest that fits four across
    the default sidebar. */
export const PROJECT_TILES = {
  small: { card: { tile: 18, line: 18 }, threads: { tile: 16, line: 18 }, corner: 12, grid: 24 },
  medium: {
    card: { tile: SPRINT_TILE_HEIGHT, line: SPRINT_TILE_HEIGHT },
    threads: { tile: 22, line: 24 },
    corner: 16,
    grid: 30,
  },
  large: { card: { tile: 34, line: 34 }, threads: { tile: 30, line: 30 }, corner: 18, grid: 40 },
} as const;

/** The title line's height, for a row and its size hint (Sidebar.tsx). A larger sidebar font can
    outgrow the tile. */
export function projectLineStyle(size: ProjectTileSize, layout: "card" | "threads"): CSSProperties {
  return {
    "--fork-sprint-line-height": `max(var(--spacing-sidebar-18), ${PROJECT_TILES[size][layout].line}px)`,
  } as CSSProperties;
}

/** What the Projects section sets for the rows in it. */
export function projectRowsStyle(size: ProjectTileSize): CSSProperties {
  return {
    ...projectLineStyle(size, "card"),
    "--fork-sprint-row-radius": `${PROJECT_TILES[size].corner}px`,
  } as CSSProperties;
}

/** Per device, like the other Projects view settings. */
export function useProjectTileSize(): [ProjectTileSize, (size: ProjectTileSize) => void] {
  return useLocalStorage("t3code:fork:sidebar-v2-project-tile-size:v1", "medium", ProjectTileSize);
}
