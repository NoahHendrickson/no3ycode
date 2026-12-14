// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/README.md` §4b and
 * `.fork/customizations.yaml#sidebar-v2-row-action-hit-area`.
 *
 * The row hover actions are icon-only, so their box is the entire pointer
 * target. Upstream sizes each one from padding around a 12px glyph at its own
 * call site — five call sites across two row variants — which is how they
 * drifted to 24x18 and 28x18, both under the 24px minimum and both invisible
 * until clicked.
 *
 * Assertions are textual because `SidebarV2Row` is not exported and the outcome
 * being guarded is a rendered box size, which needs the whole sidebar standing
 * up to observe. What is checked is the property that actually fails in a sync:
 * every action button reads the shared class rather than carrying padding of
 * its own, and the card's trailing cell is tall enough to hold one.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const sidebarV2 = readSibling("../components/Sidebar.tsx");
const chromeRows = readSibling("../custom/SidebarV2ChromeRows.tsx");
const trailingColumn = readSibling("../custom/sidebarV2TrailingColumn.ts");
const groupHeader = readSibling("../custom/SidebarV2ProjectGroupHeader.tsx");
const theme = readSibling("../theme.custom.css");
const button = readSibling("../components/ui/button.tsx");
const iconButton = readSibling("../custom/SidebarV2IconButton.tsx");
// The card's hover cell, its pinned glyph and the snooze button, moved out of Sidebar.tsx so a
// sprint card draws the same ones (fork-sprints).
const actionCell = readSibling("../custom/ThreadRowActionCell.tsx");
const snoozeMenu = readSibling("../custom/SidebarSnoozeMenuButton.tsx");
const rowActionSources = `${sidebarV2}\n${actionCell}\n${snoozeMenu}`;

/** Every row action, and how many times each is rendered: "Settle thread" twice
 * because the card and the slim row both offer it. A label that stops appearing
 * has lost its button; one that appears more often has grown a call site this
 * guard has never seen. */
const ROW_ACTIONS: ReadonlyArray<readonly [label: string, count: number]> = [
  // Pin is the card's hover action; Unpin is the pinned marker both variants draw.
  ["Pin thread", 1],
  ["Unpin thread", 1],
  ["Snooze thread", 1],
  ["Settle thread", 2],
  ["Un-settle thread", 1],
  ["Wake thread now", 1],
];

/** The opening tag can't be sliced on its first `>` — the snooze trigger's
 * `onClick={(event) => …}` sits between the label and the class. A fixed window
 * comfortably covers the longest of the set. */
const TAG_WINDOW = 400;

/** Each place a label is rendered (an icon button's `aria-label`, a slim action's `label`),
    as the opening tag that carries it. */
function openingTags(label: string): string[] {
  return [...rowActionSources.matchAll(new RegExp(`(?:aria-)?label="${label}"`, "gu"))].map(
    (match) =>
      rowActionSources.slice(
        rowActionSources.lastIndexOf("<", match.index),
        match.index + TAG_WINDOW,
      ),
  );
}

describe("fork guard: sidebar-v2-row-action-hit-area", () => {
  it("dresses the sweep verb badge in the card's chip recipe", () => {
    // Upstream's badge is a --primary tint, the white action tone on the fork
    // palettes; the stamp is what theme.custom.css keys the chip fill on. A
    // sync that drops it lights the badge up like a button with CI green.
    expect(sidebarV2).toMatch(/role="status"\s+(?:\/\*[\s\S]*?\*\/\s+)?data-fork-sweep-badge=""/u);
    expect(theme).toMatch(
      /\[data-fork-sweep-badge\]\s*\{[^}]*background: var\(--fork-context-chip-bg\);/u,
    );
  });

  it("sizes the shared action box at 24px with a visible hover surface", () => {
    // Every icon-only control in the list is the Storybook Button, ghost-tint, pinned to the
    // trailing column's fixed boxes: Button's icon sizes grow below sm, the column's offsets don't.
    expect(iconButton).toContain('variant="ghost-tint"');
    expect(iconButton).toContain('row: { size: "icon-xs", className: "size-6" }');
    expect(iconButton).toContain(
      'header: { size: "icon", className: "size-8 rounded-(--radius-sidebar-row)" }',
    );
    // The fill makes the target legible, and a foreground tint stays a step off the row's own
    // hover and selected fills (accent is one of them in some themes).
    const tint = readSibling("../components/ui/button.tsx").split('"ghost-tint":')[1] ?? "";
    expect(tint.slice(0, tint.indexOf('",'))).toContain("[:hover,[data-pressed]]:bg-foreground/10");
    // No compositor layer per hidden row action.
    expect(iconButton).toContain(
      '"[&:not([aria-haspopup]):not(:disabled):not([aria-disabled=true])]:will-change-auto"',
    );
    // The 44px coarse-pointer target and the focus edge come from Button's base, an ::after on a
    // positioned box.
    expect(button).toContain("pointer-coarse:after:min-h-11");
    expect(button).toContain("pointer-coarse:after:min-w-11");
    expect(button).toContain("focus-visible:ring-2");
  });

  it("renders every row action from the shared component", () => {
    // The card's actions are SidebarV2IconButton; the three slim-row branches are one
    // SidebarV2SlimRowAction, which is what stopped them being three copies.
    const offenders = ROW_ACTIONS.flatMap(([label]) =>
      openingTags(label)
        .filter(
          (tag) =>
            !tag.startsWith("<SidebarV2IconButton") && !tag.startsWith("<SidebarV2SlimRowAction"),
        )
        .map(() => label),
    );
    expect(offenders).toEqual([]);
    expect(iconButton).toContain("className={SIDEBAR_V2_SLIM_ROW_ACTION_CLASS}");
    // The header's buttons are the same component at the design's 32px.
    expect(groupHeader).toMatch(/<SidebarV2IconButton\s+box="header"/u);
  });

  it("keeps every row action on screen", () => {
    const found = ROW_ACTIONS.map(([label]) => [label, openingTags(label).length] as const);
    expect(found).toEqual(ROW_ACTIONS.map(([label, count]) => [label, count]));
  });

  it("leads the card's hover cell with pin, and unpins from the pinned marker", () => {
    // Source order is render order inside the hover cell's flex row.
    const pin = actionCell.indexOf('aria-label="Pin thread"');
    const snooze = actionCell.indexOf("<SnoozeMenuButton");
    expect(pin).toBeGreaterThanOrEqual(0);
    expect(snooze).toBeGreaterThan(pin);
    expect(sidebarV2).toMatch(/<ThreadRowActionCell\b[\s\S]*?reveal="v2-row"/u);
    // The one Unpin (the census above counts it) is the pinned marker itself, not a
    // hover action: it is ThreadRowPinnedMark's, which the row's pinIndicator draws.
    const unpin = actionCell.indexOf('aria-label="Unpin thread"');
    expect(unpin).toBeGreaterThanOrEqual(0);
    const owners = [...actionCell.slice(0, unpin).matchAll(/function (\w+)\(/gu)];
    expect(owners.at(-1)?.[1]).toBe("ThreadRowPinnedMark");
    expect(sidebarV2).toMatch(
      /const pinIndicator = props\.isPinned \? \(\s*<ThreadRowPinnedMark\b/u,
    );
    // Visible at rest, so on a touch-only screen its 44px coarse hit area would
    // swallow taps meant to open the row.
    expect(openingTags("Unpin thread")[0]).toContain(
      "[@media(any-hover:none)]:pointer-events-none",
    );
  });

  it("lets no action re-grow padding of its own", () => {
    // The exact regression: a sync restores `px-2`/`px-1.5` at a call site, the
    // shared class stays in the file, and one button silently goes back to
    // being a different shape from the other four.
    //
    // The lookahead is load-bearing: `\b` sits between `2` and `.`, so a bare
    // `\bpx-2\b` also matches `px-2.5` — the slim rows' own documented padding,
    // and one this file names twice. With a 400-char window spanning into
    // sibling elements, that spelling drifting into any window would block CI
    // on a correct change.
    const padded = ROW_ACTIONS.flatMap(([label]) =>
      openingTags(label)
        .filter((tag) => /className=[\s\S]*?\bpx-(?:1\.5|2)(?![\w.])/u.test(tag))
        .map(() => label),
    );
    expect(padded).toEqual([]);
  });

  it("gives the card's trailing cell room for a 24px target", () => {
    // Title line is 14px; the cell holding the actions has to be 24 or the
    // button is clipped. It centres in the line and overhangs into py-2/gap-2.
    // Matched on w-0, the actions cell's own zero-width collapse.
    const cardActions = /"((?:[^"\s]+\s)*w-0\s[^"]*)"/u.exec(actionCell)?.[1];
    expect(cardActions).toBeDefined();
    expect(cardActions).toMatch(/\bh-6\b/u);
    expect(cardActions).toMatch(/\bshrink-0\b/u);
  });

  it("nudges both row variants onto the trailing column's axis", () => {
    // Glyph alignment, not box alignment. The axis is 24px in from the panel's
    // content edge — the chrome rows' pe-3 plus half their 24px button. A card
    // reaches its edge through list pad 8 + its own px-3; a 12px status box
    // flush there centres at 26, so the mark spends -me-0.5 to land on 24 and
    // its actions sit left of it, owing nothing of their own; the slim rows'
    // right-0 overlay sits on the list's bare 8px edge and spends me-1; the
    // header's plus is the one 32px control and centres on the axis from that
    // same bare edge by its size alone; the shelf chevron's px-2.5 lands its
    // 12px glyph on the axis by itself. Every offset is derived in one
    // module, so this asserts the values there and that each row reaches for
    // the one meant for it. A row reading another row's offset is the drift
    // this replaced inline strings to stop.
    const offsets = /SIDEBAR_V2_TRAILING_OFFSET = \{([\s\S]*?)\} as const;/u.exec(
      trailingColumn,
    )?.[1];
    expect(offsets).toBeDefined();
    expect(offsets).toMatch(/cardActions:\s*""/u);
    expect(offsets).toMatch(/cardStatus:\s*"-me-0\.5"/u);
    expect(offsets).toMatch(/slimActions:\s*"me-1"/u);
    expect(offsets).toMatch(/headerPlus:\s*"-me-2\.5"/u);
    expect(offsets).toMatch(/shelfChevron:\s*""/u);
    expect(offsets).toMatch(/chromeRow:\s*""/u);
    expect(offsets).toMatch(/chromeStatus:\s*"-me-0\.5"/u);
    expect(sidebarV2).toContain("SIDEBAR_V2_TRAILING_OFFSET.cardActions");
    expect(sidebarV2).toContain("SIDEBAR_V2_TRAILING_OFFSET.cardStatus");
    expect(trailingColumn).toContain("SIDEBAR_V2_TRAILING_OFFSET.slimActions");
    expect(groupHeader).toContain("SIDEBAR_V2_TRAILING_OFFSET.headerPlus");
    expect(readSibling("../custom/SidebarChromeButton.tsx")).toContain(
      "SIDEBAR_V2_TRAILING_OFFSET.chromeRow",
    );
    expect(chromeRows).toContain("SIDEBAR_V2_TRAILING_OFFSET.chromeStatus");
    expect(readSibling("../custom/SidebarV2StatusSectionHeader.tsx")).toContain(
      "SIDEBAR_V2_TRAILING_OFFSET.headerPlus",
    );
    // Working (upstream #13926, ported in the 2026-10-02 sync), Snoozed and
    // Settled shelves each carry the chevron.
    const shelfChevrons = [...sidebarV2.matchAll(/SIDEBAR_V2_TRAILING_OFFSET\.shelfChevron/gu)];
    expect(shelfChevrons.length).toBe(3);
    // The actions cell widens and shows on hover or focus. group-any-hover
    // (upstream #15536): a secondary hovering pointer on a touch-primary
    // device reveals the actions too.
    const v2RowReveal = /"v2-row":\s*"([^"]*)"/u.exec(actionCell)?.[1];
    expect(v2RowReveal).toBeDefined();
    expect(v2RowReveal).toContain(
      "group-any-hover/v2-row:w-auto group-any-hover/v2-row:opacity-100",
    );
    expect(v2RowReveal).toContain("focus-within:w-auto focus-within:overflow-visible");
    // The chrome rows' share of the same axis: 4px, and only 4px — the list
    // pays for its own scroll gutter now (fork-sidebar-chrome guards that), so
    // a scrollbar term reappearing here would double-count it.
    //
    // Matched against the token rather than against one spelling of it. The
    // realistic sync outcome is a conflict resolved by keeping both terms —
    // `gap-1 pe-1 pe-[var(--app-scrollbar-width)]` — which is the exact
    // double-count this exists to catch and which a needle written as
    // `pe-[calc(var(--app-scrollbar-width)` sails through, that spelling having
    // never appeared in any revision of the file. Likewise `pe-1` as a
    // substring also accepts `pe-1.5` and `pe-10`, so it is bounded.
    expect(chromeRows).not.toMatch(/pe-\[[^\]]*--app-scrollbar-width/u);
    // 16px icons, matching the marks they line up with. Asserted positively:
    // a negative on `size-5` is anchored to class order and walks straight
    // through `className="shrink-0 size-5"`.
    // New agent / New sprint / Pull requests render through ChromeLabeledAction's
    // Icon slot; the Threads row mounts its add, sort and filter glyphs
    // directly. Pin size-4 either way.
    expect(chromeRows).toContain("icon={NavigationArrowIcon}");
    expect(chromeRows).toContain("icon={StructureFolderIcon}");
    expect(chromeRows).toContain("icon={GitPullRequestIcon}");
    expect(chromeRows).toMatch(/<FolderPlusIcon[\s\S]{0,120}?\bsize-4\b/u);
    const labeledIcon = /<Icon className="([^"]*)"/u.exec(chromeRows)?.[1];
    expect(labeledIcon, "ChromeLabeledAction icon class missing").toBeDefined();
    expect(labeledIcon).toMatch(/\bsize-4\b/u);
    expect(chromeRows).toMatch(/<SettingsIcon[\s\S]{0,120}?\bsize-4\b/u);
    expect(chromeRows).toMatch(/<ArrowUpDownIcon[\s\S]{0,120}?\bsize-4\b/u);
    // The shelf headers' chevrons, 4px the other way: their row is px-2.5,
    // so a flush 12px glyph centres 6px in where a card's trailing box takes 8.
    // Working, Snoozed and Settled shelves since the 2026-10-02 sync.
    const chevrons = [...sidebarV2.matchAll(/"size-3 ([^"]*transition-transform[^"]*)"/gu)];
    expect(chevrons.length).toBe(3);
  });

  it("keeps status out of the trailing actions cell", () => {
    // Status used to share the trailing grid cell with the hover actions; on
    // hover the status span went to opacity-0, became a stacking context, and
    // hit-tested above settle. The mark sits on the trailing end again (Figma
    // 364:17299) but in a cell of its own, after the actions grid, and that
    // cell is never a target — assert both. Either variant regressing puts
    // the mark back in the crossfade cell. The card's box comes from the
    // shared alignment module (custom/sidebarV2CardAlignment); the slim shelf
    // row's stays a literal 14px.
    expect(sidebarV2).toContain(
      "pointer-events-none flex shrink-0 items-center justify-center overflow-hidden",
    );
    expect(sidebarV2).toContain("SIDEBAR_V2_CARD_ALIGNMENT.statusBox");
    expect(sidebarV2).toContain(
      "pointer-events-none flex size-[14px] shrink-0 items-center justify-center",
    );
    // Idle and live marks alike render through the shared status-mark switch,
    // card rows drawing the idle dot. Slim rows mount their slot only when a
    // mark draws, so an idle settled row leaves no hole before its title.
    const statusMark = (idle: string) =>
      new RegExp(
        `<SidebarV2StatusMark\\b[^>]*status=\\{topStatus\\}[^>]*idle=\\{showDiscardDraft \\? "draft" : "${idle}"\\}[^>]*/>`,
        "u",
      );
    expect(sidebarV2).toMatch(statusMark("dot"));
    expect(sidebarV2).toMatch(
      /\{topStatus === null && !showDiscardDraft \? null : \(\s*<span className="pointer-events-none flex size-\[14px\][^"]*">\s*<SidebarV2StatusMark status=\{topStatus\} seed=\{threadKey\} idle="draft" \/>/u,
    );
    // Order inside the card's trailing group: the actions cell closes before
    // the status box opens, so the two can never share a stacking context.
    const actionsCell = sidebarV2.indexOf('data-fork-thread-card-actions=""');
    const cardStatus = sidebarV2.search(statusMark("dot"));
    expect(actionsCell).toBeGreaterThanOrEqual(0);
    expect(cardStatus).toBeGreaterThan(actionsCell);
    expect(sidebarV2.slice(actionsCell, cardStatus)).toContain(
      "SIDEBAR_V2_CARD_ALIGNMENT.statusBox",
    );
  });
});
