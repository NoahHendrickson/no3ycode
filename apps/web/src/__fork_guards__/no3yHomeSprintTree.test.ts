// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#no3y-home-sprint-tree`.
 *
 * Projects have flat thread previews.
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
  it("builds project previews from child shells", () => {
    const grouping = read("fork/mobileStatusGrouping.ts");
    expect(grouping).toContain("no3yHostChildren(");
    expect(read("fork/no3yHostThreads.ts")).toContain(".slice(0, PROJECT_PREVIEW_LIMIT)");
  });

  it("uses the project child row for previews while retaining the project status", () => {
    const row = read("fork/No3yHostSections.tsx");
    expect(row).toMatch(
      /<No3yThreadRowButton\s+key=\{key\}\s+variant="projectChild"\s+thread=\{branch.thread\}/u,
    );
    expect(row).toContain("liftedHostStatus(props.item)");
  });

  it("folds a project's previews and links to its Threads page", () => {
    const row = read("fork/No3yHostSections.tsx");
    expect(row).toContain("<TreeChevron");
    expect(row).toContain('"Collapse threads"');
    const list = read("fork/No3yThreadsListView.tsx");
    expect(list).toContain("useNo3yCollapsedHostTrees()");
    expect(list).toContain('StackActions.push("No3yProjectThreads"');
  });

  it("keeps the turned-down hosts in device preferences", () => {
    expect(read("src/persistence/mobile-preferences.ts")).toContain(
      "preferences.no3yCollapsedHostTrees = parsed.no3yCollapsedHostTrees.filter(",
    );
    expect(read("fork/useNo3yCollapsedHostTrees.ts")).toContain("no3yCollapsedHostTrees:");
  });
});
