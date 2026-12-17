// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#no3y-sprint-threads-sheet`.
 *
 * Pins the iPhone's way into a sprint's or coordinator's threads, which an upstream sync could
 * silently drop: the thread bar gets the open thread's id, draws the host's Threads button, and
 * the root stack pushes project lists and presents coordinator lists as sheets.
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

  it("opens the project page or coordinator sheet from the Threads button", () => {
    expect(screenHeader).toMatch(/useNo3yThreadHost\(/u);
    expect(screenHeader).toMatch(
      /StackActions\.push\(\s*host.kind === "sprint" \? "No3yProjectThreads" : "No3yHostThreads",\s*hostRef/u,
    );
    expect(screenHeader).toMatch(/<No3yThreadsButton/u);
  });

  it("keeps the project page on the stack when pushing a child and dismisses only the coordinator sheet", () => {
    expect(stack).toMatch(
      /No3yProjectThreads: createNativeStackScreen\(\{\s*screen: No3yHostThreadsSheet,\s*options: pageRoute\(\{ header: "none" \}\)/u,
    );
    expect(sheet).toContain('const page = useRoute().name === "No3yProjectThreads"');
    expect(sheet).toContain('PROJECT_VIEWS = ["Threads", "PRs", "Notes"]');
    expect(sheet).toMatch(
      /<Menu\s[\s\S]*?accessibilityLabel=\{activeView\}[\s\S]*?chevron\.up\.chevron\.down/u,
    );
    expect(sheet).not.toContain("<SegmentedControl");
    expect(sheet).toMatch(
      /if \(!page\) navigation\.goBack\(\);\s*navigation\.dispatch\(StackActions\.push\("Thread", params\)\)/u,
    );
    expect(sheet).toMatch(
      /accessibilityLabel="Back"\s+icon=\{ArrowLeft01Icon\}\s+onPress=\{\(\) => navigation\.goBack\(\)\}/u,
    );
    expect(stack).toMatch(
      /No3yHostThreads: createNativeStackScreen\(\{\s*screen: No3yHostThreadsSheet,\s*options: no3ySheetOptions\(sheetRoute\(\{ detent: 0\.5, maxDetent: 0\.9, header: "none" \}\)\),/u,
    );
  });

  it("lists rows from shells, holding the host's family while open", () => {
    expect(sheet).toContain('variant={kind === "sprint" ? "projectChild" : "child"}');
    const row = read("../../../mobile/fork/No3yThreadRow.tsx");
    const coordinatorRow = read("../../../mobile/fork/No3yHostThreadRow.tsx");
    expect(row + coordinatorRow).not.toMatch(/model-reason|ⓘ/u);
    expect(row).toMatch(/case "projectChild":\s*case "card":/u);
    const card = row.split('case "projectChild":')[1]?.split("{trailingMarks}")[0];
    expect(card).toMatch(
      /const modelMark =[\s\S]*?no3yModelLabel\(thread.modelSelection.model\)[\s\S]*?variant === "projectChild" \?\s*\(?\s*modelMark[\s\S]*?"No folder"/u,
    );
    expect(sheet).toContain("useNo3yHostChildren(");
    expect(sheet).toContain("useNo3yHostFamily(environmentId, threadId, true);");
    const hostHook = read("../../../mobile/fork/useNo3yThreadHost.ts");
    expect(hostHook).toMatch(/environmentThreadShells\.quietThreadShellsAtom/u);
    expect(hostHook).toMatch(/threadFamilies\.mount\(appAtomRegistry, environmentId, threadId\)/u);
    expect(sheet).not.toMatch(/environmentThreadDetails|threadDetailAtom|subscribeThread/u);
  });
});
