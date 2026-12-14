// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-sidebar-row-hover-card`.
 * Pins the shared sidebar row hover card invariant so per-row `<Tooltip>` popups do not return.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const customizations = readSibling("../../../../.fork/customizations.yaml");
const sidebar = readSibling("../components/Sidebar.tsx");
const hoverCardHook = readSibling("../custom/SidebarRowHoverCard.tsx");

describe("fork guard: fork-sidebar-row-hover-card", () => {
  it("is registered in the manifest", () => {
    expect(customizations).toContain("- id: fork-sidebar-row-hover-card");
  });

  it("delegates sidebar row hover cards to SharedTooltip instead of a parallel tooltip implementation", () => {
    expect(hoverCardHook).toContain("useSharedTooltip(");
    expect(hoverCardHook).toContain('"data-fork-row-hover-card"');
  });

  it("wires SidebarThreadRow through useSidebarRowHoverCard without per-row ThreadHoverCardPopup wrappers", () => {
    const tooltipStart = sidebar.indexOf("function SidebarThreadTooltip(");
    const rowStart = sidebar.indexOf("const SidebarThreadRow = memo(");
    const rowEnd = sidebar.indexOf("export default function Sidebar(", rowStart);
    expect(tooltipStart).toBeGreaterThan(-1);
    expect(rowStart).toBeGreaterThan(tooltipStart);
    expect(rowEnd).toBeGreaterThan(rowStart);
    const tooltipSource = sidebar.slice(tooltipStart, rowStart);
    const rowSource = sidebar.slice(rowStart, rowEnd);
    expect(tooltipSource).not.toContain("<ThreadHoverCardPopup");
    expect(rowSource).not.toContain("<ThreadHoverCardPopup");
    expect(rowSource).toContain("useSidebarRowHoverCard(");
  });
});
