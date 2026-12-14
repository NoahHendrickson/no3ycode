// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-sprints-grid`.
 * The Projects section can show its projects as tiles, switched from its View settings menu.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const customizations = readSibling("../../../../.fork/customizations.yaml");
const sidebar = readSibling("../components/Sidebar.tsx");
const grid = readSibling("../custom/sprints/SidebarV2SprintsGrid.tsx");

describe("fork guard: fork-sprints-grid", () => {
  it("is registered in the manifest", () => {
    expect(customizations).toContain("- id: fork-sprints-grid");
  });

  it("puts Show as grid in the Projects View settings menu and draws the grid when it is on", () => {
    expect(sidebar).toContain("renderTrailing={renderSprintsSectionSettings}");
    expect(sidebar).toContain("<SidebarV2SprintsGridMenuItem");
    expect(sidebar).toContain("{sprintsGrid ? (");
    expect(sidebar).toContain("<SidebarV2SprintsGrid");
  });

  it("keeps the choice per device and reads each tile's status from the card's ladder", () => {
    expect(grid).toContain("useLocalStorage(SPRINTS_GRID_STORAGE_KEY");
    expect(grid).toContain("withBotWorkAttention(");
    expect(grid).toContain("resolveSidebarV2CardStatus(");
    expect(grid).toContain("Show as grid");
  });
});
