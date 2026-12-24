// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#no3y-sprint-threads-sheet`.
 *
 * Pins the iPhone's way into a sprint's threads, which an upstream sync could silently drop: the
 * thread bar gets the open thread's id, draws the host's Threads button, and the root stack
 * pushes the project's list.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const read = (path: string) =>
  NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(path, import.meta.url)), "utf8");

const routeScreen = read("../../../mobile/src/features/threads/ThreadRouteScreen.tsx");
const threadHeader = read("../../../mobile/src/features/threads/ThreadHeader.tsx");
const screenHeader = read("../../../mobile/fork/No3yScreenHeader.tsx");
const stack = read("../../../mobile/src/Stack.tsx");
const sheet = read("../../../mobile/fork/No3yHostThreadsSheet.tsx");

describe("no3y-sprint-threads-sheet", () => {
  it("passes the open thread's id to the no3y thread bar", () => {
    expect(routeScreen).toMatch(/no3yThread=\{\{[\s\S]*?threadId: selectedThread\.id,/u);
    expect(threadHeader).toMatch(/readonly threadId: ThreadId;/u);
  });

  it("opens the project page from the Threads button", () => {
    expect(screenHeader).toMatch(/useNo3yThreadHost\(/u);
    expect(screenHeader).toContain('StackActions.push("No3yProjectThreads", hostRef)');
    expect(screenHeader).toMatch(/<No3yThreadsButton/u);
  });

  it("keeps the project page on the stack when pushing a child", () => {
    expect(stack).toMatch(
      /No3yProjectThreads: createNativeStackScreen\(\{\s*screen: No3yProjectThreadsPage,\s*options: pageRoute\(\{ header: "none" \}\)/u,
    );
    expect(sheet).toMatch(/<Menu\s[\s\S]*?chevron\.up\.chevron\.down/u);
    expect(sheet).not.toContain("<SegmentedControl");
    expect(sheet).toContain('navigation.dispatch(StackActions.push("Thread",');
    expect(sheet).toContain('accessibilityLabel="Back"');
  });

  it("lists rows from shells, holding the host's family while open", () => {
    expect(sheet).toContain('variant="projectChild"');
    const row = read("../../../mobile/fork/No3yThreadRow.tsx");
    expect(row).not.toMatch(/model-reason|ⓘ/u);
    expect(row).toMatch(/case "projectChild":\s*case "card":/u);
    const card = row.split('case "projectChild":')[1]?.split("{trailingMarks}")[0];
    expect(card).toMatch(
      /const modelMark =[\s\S]*?no3yModelLabel\(thread.modelSelection.model\)[\s\S]*?variant === "projectChild" \?\s*\(?\s*modelMark[\s\S]*?"No folder"/u,
    );
    expect(sheet).toContain("useNo3yHostChildren(");
    expect(sheet).toContain("useHostPullRequestsPane(");
    const prs = read("../../../mobile/fork/No3yHostPullRequests.tsx");
    expect(prs).toContain("sprintPullRequests(threads, { environmentId, threadId })");
    expect(prs).toContain("sprintPullRequestSections(");
    expect(prs).toContain("<RowPullRequestChip");
    expect(sheet).toContain("useNo3yHostFamily(environmentId, threadId, true);");
    const hostHook = read("../../../mobile/fork/useNo3yThreadHost.ts");
    expect(hostHook).toMatch(/environmentThreadShells\.quietThreadShellsAtom/u);
    expect(hostHook).toMatch(/threadFamilies\.mount\(appAtomRegistry, environmentId, threadId\)/u);
    expect(sheet).not.toMatch(/environmentThreadDetails|threadDetailAtom|subscribeThread/u);
  });
});
