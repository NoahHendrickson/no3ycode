// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#no3y-projects-grid`.
 *
 * The iPhone Home can show its Projects as rows of four tiles, toggled from the Projects header's
 * long-press menu and kept in device preferences.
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
  it("builds Home's project rows as grid rows when the preference is on", () => {
    const list = read("fork/No3yThreadsListView.tsx");
    expect(list).toContain("projectsGrid: projectsGrid.on,");
    expect(list).toContain("<No3yProjectsGridRow");
    expect(read("fork/mobileStatusGrouping.ts")).toContain('type: "no3y-projects-grid-row"');
    expect(read("fork/useNo3yProjectsGrid.ts")).toContain(
      "no3yProjectsGrid: current.no3yProjectsGrid !== true",
    );
  });

  it("offers Show as grid on the Projects header's long press", () => {
    const header = read("fork/No3yHostSections.tsx");
    expect(header).toContain('title: "Show as grid"');
    expect(header).toContain('if (props.section === "sprints") return <ProjectsSectionLabel');
  });

  it("keeps the choice in device preferences", () => {
    expect(read("src/persistence/mobile-preferences.ts")).toContain(
      "preferences.no3yProjectsGrid = parsed.no3yProjectsGrid;",
    );
  });
});
