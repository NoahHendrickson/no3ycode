// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#no3y-home-sprint-tree`.
 *
 * Projects have flat thread previews. Coordinators retain their tree and PR summary.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const read = (path: string) =>
  NodeFS.readFileSync(
    NodeURL.fileURLToPath(new URL(`../../../mobile/${path}`, import.meta.url)),
    "utf8",
  );

describe("no3y-home-sprint-tree", () => {
  it("builds project previews and coordinator branches from child shells", () => {
    const grouping = read("fork/mobileStatusGrouping.ts");
    expect(grouping).toContain("no3yHostChildren(");
    expect(grouping).toContain("sprintPullRequests(input.threads");
    expect(read("fork/no3yHostThreads.ts")).toContain("const BRANCH_LIMIT = 2;");
  });

  it("uses the project child row for previews while retaining the project status", () => {
    const row = read("fork/No3yHostSections.tsx");
    expect(row).toMatch(
      /<No3yThreadRowButton\s+variant="projectChild"\s+thread=\{branch.thread\}/u,
    );
    expect(row).toContain("liftedHostStatus(props.item)");
  });

  it("retains the coordinator tree, chevron and host-specific Threads links", () => {
    const row = read("fork/No3yHostSections.tsx");
    for (const piece of ["<TreeLine", "<BranchRow", "<TreeChevron", "pullRequestRowChip("]) {
      expect(row, piece).toContain(piece);
    }
    expect(row).toContain('"Collapse threads"');
    const list = read("fork/No3yThreadsListView.tsx");
    expect(list).toContain("useNo3yCollapsedHostTrees()");
    expect(list).toContain("no3yHostKind(host)");
    expect(list).toContain("StackActions.push(no3yHostThreadsRoute(");
  });

  it("keeps the turned-down hosts in device preferences", () => {
    expect(read("src/persistence/mobile-preferences.ts")).toContain(
      "preferences.no3yCollapsedHostTrees = parsed.no3yCollapsedHostTrees.filter(",
    );
    expect(read("fork/useNo3yCollapsedHostTrees.ts")).toContain("no3yCollapsedHostTrees:");
  });
});
