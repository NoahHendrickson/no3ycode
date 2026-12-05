// @effect-diagnostics nodeBuiltinImport:off
/**
 * Fork guard — see `.fork/customizations.yaml#fork-sprint-tiles`.
 * Sprints lead with their own tile on web and iOS, made when a sprint is created and kept current
 * by the sidebar's sprint refresh.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { SPRINT_TILE_ASPECT, SPRINT_TILE_FILE } from "@t3tools/client-runtime/fork-sprint-tile";
import { describe, expect, it } from "vite-plus/test";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const customizations = readSibling("../../../../.fork/customizations.yaml");
const sidebar = readSibling("../components/Sidebar.tsx");
const header = readSibling("../custom/bots/BotHeaderIcon.tsx");
const create = readSibling("../custom/sprints/useCreateSprint.ts");
const refresh = readSibling("../custom/sprints/useRefreshSprintRules.ts");
const mobileRows = readSibling("../../../mobile/fork/No3yHostSections.tsx");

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
    expect(row).toContain("<SprintTile sprint={thread} size={26} />");
    expect(row).toContain("sprintTile ??");
    expect(row).toContain("const titleLead =");
    expect(row).toContain("{titleLead}");
    expect(header).toContain("<SprintTilePicker sprint={shell} size={26}");
    expect(mobileRows).toContain("<No3ySprintTile");
  });

  it("makes the tile when a sprint is created, and keeps it current on refresh", () => {
    expect(create).toContain("keepSprintTile(");
    expect(refresh).toContain("keepSprintTile(");
  });
});
