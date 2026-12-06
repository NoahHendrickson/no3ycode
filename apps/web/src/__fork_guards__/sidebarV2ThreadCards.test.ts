// @effect-diagnostics nodeBuiltinImport:off
/**
 * Fork guard — see `.fork/customizations.yaml#sidebar-v2-thread-cards`.
 *
 * The Threads list's cards: title alone, then the folder and model, the status
 * mark centred on the card. Projects and Coordinators rows keep the full card.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import {
  SIDEBAR_V2_CARD_ALIGNMENT,
  SIDEBAR_V2_CARD_ALIGNMENT_PX,
  sidebarV2ThreadCardHeight,
} from "../custom/sidebarV2CardAlignment";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const sidebar = readSibling("../components/Sidebar.tsx");
const subtitle = readSibling("../custom/SidebarV2ThreadCardSubtitle.tsx");

describe("fork guard: sidebar-v2-thread-cards", () => {
  it("tells thread cards from Projects and Coordinators rows", () => {
    expect(sidebar).toContain("inListSection={options.inListSection === true}");
    expect(sidebar).toContain("const threadCard = props.inListSection !== true;");
  });

  it("leads a thread card with its title alone", () => {
    expect(sidebar).toMatch(
      /const titleLead =[^;]*?props\.inListSection !== true[^;]*?\? [^;]*?null/u,
    );
  });

  it("draws the folder and model under the title, 1px under its type", () => {
    expect(sidebar).toMatch(/threadCard \? \(\s*<SidebarV2ThreadCardSubtitle/u);
    expect(sidebar).toMatch(/\|\|\s*\/\*[^*]*\*\/\s*threadCard \? null : \(/u);
    expect(subtitle).toContain("text-sidebar-label");
    expect(subtitle).not.toContain("justify-between");
  });

  it("centres the status mark on the card", () => {
    expect(sidebar).toContain("SIDEBAR_V2_CARD_ALIGNMENT.threadCardStatus");
    expect(SIDEBAR_V2_CARD_ALIGNMENT.threadCardStatus).toContain("top-1/2");
    expect(SIDEBAR_V2_CARD_ALIGNMENT.threadCardStatus).toContain("-translate-y-1/2");
  });

  it("hints the drawn height of a thread card", () => {
    const px = SIDEBAR_V2_CARD_ALIGNMENT_PX;
    expect(sidebarV2ThreadCardHeight()).toBe(52);
    expect(sidebar).toContain(
      `[contain-intrinsic-size:auto_calc(var(--spacing-sidebar-18)_+_var(--spacing-sidebar-16)_+_${sidebarV2ThreadCardHeight() - px.titleLine - px.metaLine}px)]`,
    );
  });
});
