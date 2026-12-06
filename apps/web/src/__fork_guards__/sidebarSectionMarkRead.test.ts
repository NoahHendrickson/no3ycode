// @effect-diagnostics nodeBuiltinImport:off
/** Fork guard — see `.fork/customizations.yaml#sidebar-section-mark-read`. */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const read = (path: string) =>
  NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(path, import.meta.url)), "utf8");

describe("fork guard: sidebar-section-mark-read", () => {
  it("gives every section header the button, over the whole section", () => {
    const sidebar = read("../components/Sidebar.tsx").replaceAll(/\s+/gu, " ");
    expect(sidebar).toContain(
      "withMarkRead( section.allThreads, renderGroupingControls, completedHolds.skip, )",
    );
    expect(sidebar).toContain(
      "markReadItem={ <SidebarV2MarkReadMenuItem threads={section.allThreads}",
    );
    for (const threads of ["pinnedThreads", "snoozedThreads", "settledThreads"]) {
      expect(sidebar).toMatch(new RegExp(`withMarkRead\\( ?${threads},`, "u"));
    }
    expect(sidebar).toContain("withHostsMarkRead(sprintThreads, renderListSectionSettings)");
    expect(sidebar).toContain("withHostsMarkRead(coordinatorThreads, renderListSectionSettings)");
  });

  it("gives a Threads panel's sections the button, over the rows they list", () => {
    const panel = read("../custom/bots/BotThreadsPanel.tsx");
    expect(panel).toContain("<BotThreadsSectionMarkRead");
    expect(panel).toContain("isUnreadMark(card.kind) ? [thread] : []");
  });

  it("reads each host's family, so children the shell leaves out are marked too", () => {
    expect(read("../custom/SidebarV2SectionMarkRead.tsx")).toContain(
      "threadFamilies.familyAtom(environmentId, threadId)",
    );
    expect(read("../custom/SidebarV2ListSection.tsx")).toContain(
      "<HostSectionEngagedContext value={hovered || focused}>",
    );
  });
});
