// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#no3y-projects-grid`.
 *
 * The iPhone Projects tab can show its projects as rows of four tiles, toggled from its header and
 * kept in device preferences.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const read = (path: string) =>
  NodeFS.readFileSync(
    NodeURL.fileURLToPath(new URL(`../../../mobile/${path}`, import.meta.url)),
    "utf8",
  );

describe("no3y-projects-grid", () => {
  it("builds the Projects tab's rows as grid rows when the preference is on", () => {
    const list = read("fork/No3yProjectsTab.tsx");
    expect(list).toContain(
      "no3yProjectsListItems(listNo3yProjects({ threads, now: nowIso }), grid.on)",
    );
    expect(list).toContain("<No3yProjectsGridRow");
    expect(read("fork/mobileStatusGrouping.ts")).toContain('type: "no3y-projects-grid-row"');
    expect(read("fork/useNo3yProjectsGrid.ts")).toContain(
      "no3yProjectsGrid: current.no3yProjectsGrid !== true",
    );
  });

  it("offers Show as grid, and back, in the Projects header", () => {
    expect(read("fork/No3yProjectsTab.tsx")).toContain("onToggleGrid={grid.toggle}");
    expect(read("fork/No3yScreenHeader.tsx")).toContain(
      'accessibilityLabel={props.grid ? "Show as list" : "Show as grid"}',
    );
  });

  it("keeps the choice in device preferences", () => {
    expect(read("src/persistence/mobile-preferences.ts")).toContain(
      "preferences.no3yProjectsGrid = parsed.no3yProjectsGrid;",
    );
  });
});
