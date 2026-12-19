// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-sprint-tiles`.
 * Sprints lead with their own tile on web and iOS, made when a sprint is created and kept current
 * by the sidebar's sprint refresh.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import {
  SPRINT_TILE_ASPECT,
  SPRINT_TILE_FILE,
  SPRINT_TILE_HEIGHT,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { describe, expect, it } from "vite-plus/test";

import { PROJECT_TILE_HEIGHTS } from "../custom/sprints/projectTileSize";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const customizations = readSibling("../../../../.fork/customizations.yaml");
const sidebar = readSibling("../components/Sidebar.tsx");
const header = readSibling("../custom/bots/BotHeaderIcon.tsx");
const create = readSibling("../custom/sprints/useCreateSprint.ts");
const refresh = readSibling("../custom/sprints/useRefreshSprintRules.ts");
const mobileRows = readSibling("../../../mobile/fork/No3yHostSections.tsx");
const chatView = readSibling("../components/ChatView.tsx");
const tileCss = readSibling("../custom/sprints/SprintTile.css");

describe("fork guard: fork-sprint-tiles", () => {
  it("is registered in the manifest", () => {
    expect(customizations).toContain("- id: fork-sprint-tiles");
  });

  it("stores the tile in the sprint folder, a little wider than tall", () => {
    expect(SPRINT_TILE_FILE).toBe("icon.json");
    expect(SPRINT_TILE_ASPECT).toBeGreaterThan(1);
  });

  it("leads sprint rows and the stage header with the tile", () => {
    const rowStart = sidebar.indexOf("const SidebarThreadRow = memo(");
    const rowEnd = sidebar.indexOf("export default function Sidebar(", rowStart);
    const row = sidebar.slice(rowStart, rowEnd);
    expect(row).toContain("<SprintTile sprint={thread} />");
    expect(row).toContain("sprintTile ??");
    expect(row).toContain("const titleLead =");
    expect(row).toContain("{titleLead}");
    expect(header).toContain("<SprintHeaderTile sprint={shell} />");
    expect(readSibling("../custom/sprints/SprintTilePicker.tsx")).toContain("<SprintTilePicker");
    expect(readSibling("../custom/sprints/SprintTile.tsx")).toContain(
      "SPRINT_HEADER_TILE_HEIGHT = 20",
    );
    expect(readSibling("../custom/sprints/SprintTilePicker.tsx")).toContain(
      "size={SPRINT_HEADER_TILE_HEIGHT}",
    );
    expect(readSibling("../custom/sprints/useSprintThreadSplit.tsx")).toContain(
      "size={SPRINT_HEADER_TILE_HEIGHT}",
    );
    expect(mobileRows).toContain("<No3ySprintTile sprint={thread} size={SPRINT_TILE_HEIGHT} />");
  });

  it("hints a sprint card's height from the tile, so offscreen sprint rows keep the scrollbar honest", () => {
    // The card's other terms: 8 + 4 + 16 + 8 around the title line, 7 + 7 on a compact card.
    expect(sidebar).toContain(
      `[contain-intrinsic-size:auto_calc(var(--spacing-sidebar-16)_+_${SPRINT_TILE_HEIGHT + 20}px_+_var(--fork-sprint-tile-growth,0px))]`,
    );
    expect(sidebar).toContain(
      `[contain-intrinsic-size:auto_calc(${SPRINT_TILE_HEIGHT + 14}px_+_var(--fork-sprint-tile-growth,0px))]`,
    );
  });

  it("lets the Projects menu size the sidebar's tiles, with today's size as the default", () => {
    expect(customizations).toContain("- id: fork-project-tile-size");
    expect(sidebar).toContain("<ProjectTileSizeMenuRow />");
    expect(PROJECT_TILE_HEIGHTS.medium).toEqual({
      card: SPRINT_TILE_HEIGHT,
      threads: 22,
      grid: 30,
    });
    for (const size of ["small", "large"] as const) {
      const growth = PROJECT_TILE_HEIGHTS[size].card - PROJECT_TILE_HEIGHTS.medium.card;
      expect(tileCss).toMatch(
        new RegExp(`tile-size="${size}"\\] \\{\\s*--fork-sprint-tile-growth: ${growth}px;`),
      );
    }
  });

  it("keeps a sprint's stage header tight to its edges, with the title chevron always shown", () => {
    expect(chatView).toContain('isElectron && forkSprintRef !== null && "sm:px-3"');
    expect(tileCss).toContain("[data-fork-sprint-header] [data-thread-title-chevron]");
    expect(tileCss).toContain("env(safe-area-inset-right) + var(--spacing) * 3");
  });

  it("makes the tile when a sprint is created, and keeps it current on refresh", () => {
    expect(create).toContain("keepSprintTile(");
    expect(refresh).toContain("keepSprintTile(");
  });
});
