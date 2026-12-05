// @effect-diagnostics nodeBuiltinImport:off
/**
 * Fork guard — see `.fork/customizations.yaml#fork-sidebar-row-hover-card`.
 * Pins the single shared sidebar row hover card so per-row `<Tooltip>` roots do not return.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const customizations = readSibling("../../../../.fork/customizations.yaml");
const sidebar = readSibling("../components/Sidebar.tsx");

describe("fork guard: fork-sidebar-row-hover-card", () => {
  it("is registered in the manifest", () => {
    expect(customizations).toContain("- id: fork-sidebar-row-hover-card");
  });

  it("mounts one SidebarRowHoverCardProvider in Sidebar.tsx with instantPosition and row hover-card marker", () => {
    expect(sidebar).toContain("<SidebarRowHoverCardProvider");
    expect(sidebar).toContain("<ThreadHoverCardPopup");
    expect(sidebar).toContain("instantPosition");
    expect(sidebar).toContain('data-fork-row-hover-card=""');
  });

  it("wires SidebarThreadRow through useSidebarRowHoverCard instead of a per-row Tooltip", () => {
    const tooltipStart = sidebar.indexOf("function SidebarThreadTooltip(");
    const rowStart = sidebar.indexOf("const SidebarThreadRow = memo(");
    const rowEnd = sidebar.indexOf("export default function Sidebar(", rowStart);
    expect(tooltipStart).toBeGreaterThan(-1);
    expect(rowStart).toBeGreaterThan(tooltipStart);
    expect(rowEnd).toBeGreaterThan(rowStart);
    const tooltipSource = sidebar.slice(tooltipStart, rowStart);
    const rowSource = sidebar.slice(rowStart, rowEnd);
    expect(tooltipSource).not.toContain("<ThreadHoverCardPopup");
    expect(rowSource).toContain("useSidebarRowHoverCard(");
    expect(rowSource).toContain("{...(hoverCardProps ?? {})}");
    expect(rowSource).not.toContain("detailsTooltip");
  });
});
