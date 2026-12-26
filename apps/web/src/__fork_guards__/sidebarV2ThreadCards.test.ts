// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#sidebar-v2-thread-cards`.
 *
 * The Threads list's cards: the title (with the PR, terminal and cloud marks
 * trailing it), then the project and model, the status mark centred on the
 * card. Projects rows keep the full card. iOS cards follow.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import {
  SIDEBAR_V2_CARD_ALIGNMENT,
  SIDEBAR_V2_CARD_ALIGNMENT_PX,
  sidebarV2ThreadCardHeight,
} from "../custom/sidebarV2CardAlignment";
import { SIDEBAR_V2_TRAILING_OFFSET } from "../custom/sidebarV2TrailingColumn";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const sidebar = readSibling("../components/Sidebar.tsx");
const subtitle = readSibling("../custom/SidebarV2ThreadCardSubtitle.tsx");
const sprintList = readSibling("../custom/sprints/SidebarV2SprintList.tsx");
const tabs = readSibling("../custom/CollapsedThreadTabs.tsx");
const mobileRow = readSibling("../../../mobile/fork/No3yThreadRow.tsx");

describe("fork guard: sidebar-v2-thread-cards", () => {
  it("draws the thread card only outside the Projects section", () => {
    expect(sidebar).toContain("inListSection={options.inListSection === true}");
    expect(sidebar).toContain("CARD_INTRINSIC_SIZE[cardShape]");
    // The subtitle replaces the repo line on thread cards; list-section rows keep the meta.
    expect(sidebar).toMatch(
      /cardShape === "threadCard" \? \(\s*<SidebarV2ThreadCardSubtitle[^]*?\) : \([^]*?<SidebarV2ThreadCardMeta/u,
    );
  });

  it("keeps the PR, terminal and cloud marks reachable on a full thread card", () => {
    expect(sidebar).toMatch(
      /props\.compact === true \|\| threadCard \? \(\s*<SidebarV2ThreadCardCompactMarks/u,
    );
  });

  // fork-thread-machine: the machine sits directly left of the status, with the PR before it.
  it.each([
    [
      "card",
      sidebar,
      "prSlot={prBadge}",
      "<SidebarV2ThreadCardMachineMark",
      "idle={showDiscardDraft",
    ],
    [
      "slim row",
      sidebar.slice(sidebar.indexOf('if (variant === "slim")')),
      "{prBadge}",
      '<ThreadMachineLabel machine={machine} mode="icon"',
      "<RelativeTimeLabel",
    ],
    [
      "project child",
      sprintList,
      "props.renderPullRequest(thread, pr)",
      "<SidebarV2ThreadCardMachineMark",
      "<SidebarV2StatusMark",
    ],
    [
      "collapsed tab",
      tabs,
      "onOpenPullRequest={openPullRequest}",
      "<ThreadMachineLabel machine={machine}",
      "<SidebarV2StatusMark status={props.status}",
    ],
  ])("orders a %s PR, machine, status", (_row, source, pr, machine, status) => {
    const [prAt, machineAt, statusAt] = [pr, machine, status].map((mark) => source.indexOf(mark));
    expect(prAt).toBeGreaterThan(-1);
    expect(machineAt).toBeGreaterThan(prAt!);
    expect(statusAt).toBeGreaterThan(machineAt!);
  });

  it("draws the project and model 1px under the title's type", () => {
    expect(subtitle).toContain("text-sidebar-label");
    expect(subtitle).not.toContain("justify-between");
  });

  it("centres the status mark on the card, on the trailing axis", () => {
    expect(sidebar).toMatch(/threadCard\s*\? SIDEBAR_V2_TRAILING_OFFSET\.threadCardStatus/u);
    expect(sidebar).toContain("SIDEBAR_V2_TRAILING_OFFSET.threadCardEnd");
    expect(sidebar).toContain("cardStatusClassName,");
    const px = SIDEBAR_V2_CARD_ALIGNMENT_PX;
    const pull = Number(/-me-([\d.]+)/u.exec(SIDEBAR_V2_TRAILING_OFFSET.cardStatus)?.[1]) * 4;
    const statusEnd = px.cardPad - pull;
    const contentEnd = statusEnd + px.statusBoxWidth + px.trailingGap;
    expect(SIDEBAR_V2_TRAILING_OFFSET.threadCardStatus).toBe(
      `absolute end-${statusEnd / 4} top-1/2 -translate-y-1/2`,
    );
    expect(SIDEBAR_V2_TRAILING_OFFSET.threadCardEnd).toBe(`pe-${contentEnd / 4}`);
  });

  it("gives the jump hint the room and the axis of the status mark it replaces", () => {
    const px = SIDEBAR_V2_CARD_ALIGNMENT_PX;
    const spacing = (prefix: string, className: string) =>
      Number(new RegExp(`(?:^|\\s)${prefix}-([\\d.]+)`, "u").exec(className)?.[1]) * 4;
    const { threadCardHint, threadCardEnd, threadCardStatus } = SIDEBAR_V2_TRAILING_OFFSET;
    const width = spacing("min-w", threadCardHint);
    const end = spacing("pe", threadCardHint);
    expect(width).toBe(spacing("pe", threadCardEnd));
    expect(end + (width - end) / 2).toBe(spacing("end", threadCardStatus) + px.statusBoxWidth / 2);
  });

  it("hints the drawn height of a thread card", () => {
    const px = SIDEBAR_V2_CARD_ALIGNMENT_PX;
    expect(SIDEBAR_V2_CARD_ALIGNMENT.threadCardRowGap).toBe(`gap-${px.threadCardRowGap / 4}`);
    expect(sidebarV2ThreadCardHeight()).toBe(52);
    expect(sidebar).toContain(
      `[contain-intrinsic-size:auto_calc(var(--spacing-sidebar-18)_+_var(--spacing-sidebar-16)_+_${sidebarV2ThreadCardHeight() - px.titleLine - px.metaLine}px)]`,
    );
  });

  it("iOS cards: no folder favicon, the PR mark kept, lines 1pt under the title", () => {
    expect(mobileRow).not.toContain("<ProjectFavicon");
    expect(mobileRow).toContain(
      "const CARD_META_TYPE = { fontSize: 15, lineHeight: 18 } as const;",
    );
    expect(mobileRow).toMatch(
      /"No folder"\}[^]{0,160}\{prMark\}[^]{0,80}\{providerMark \|\| list\?\.folderHidden \? modelMark : null/u,
    );
  });
});
