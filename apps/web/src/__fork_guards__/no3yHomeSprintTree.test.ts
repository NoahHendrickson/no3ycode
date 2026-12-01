// @effect-diagnostics nodeBuiltinImport:off
/**
 * Fork guard — see `.fork/customizations.yaml#no3y-home-sprint-tree`.
 *
 * A Home sprint or coordinator row hangs the children that matter now under its arm, leads its
 * meta line with its most urgent PR, and remembers per host when the tree is turned down.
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
  it("builds each host row's tree and PR from its children", () => {
    const grouping = read("fork/mobileStatusGrouping.ts");
    expect(grouping).toContain("no3yHostChildren(");
    expect(grouping).toContain("sprintPullRequests(input.threads");
    expect(read("fork/no3yHostThreads.ts")).toContain("const BRANCH_LIMIT = 2;");
  });

  it("draws the arm, branches, chevron and the Threads sheet link on the row", () => {
    const row = read("fork/No3yHostSections.tsx");
    for (const piece of ["<TreeLine", "<BranchRow", "<TreeChevron", "pullRequestRowChip("]) {
      expect(row, piece).toContain(piece);
    }
    expect(row).toContain('"Collapse threads"');
    const list = read("fork/No3yThreadsListView.tsx");
    expect(list).toContain("useNo3yCollapsedHostTrees()");
    expect(list).toContain('StackActions.push("No3yHostThreads"');
  });

  it("keeps the turned-down hosts in device preferences", () => {
    expect(read("src/persistence/mobile-preferences.ts")).toContain(
      "preferences.no3yCollapsedHostTrees = parsed.no3yCollapsedHostTrees.filter(",
    );
    expect(read("fork/useNo3yCollapsedHostTrees.ts")).toContain("no3yCollapsedHostTrees:");
  });
});
