// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/** Fork guard — see `.fork/customizations.yaml#sidebar-section-mark-read`. */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const read = (path: string) =>
  NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(path, import.meta.url)), "utf8");

describe("fork guard: sidebar-section-mark-read", () => {
  it("gives every section header the button, over the whole section", () => {
    const sidebar = read("../components/Sidebar.tsx").replaceAll(/\s+/gu, " ");
    for (const threads of [
      "section.allThreads",
      "pinnedThreads",
      "snoozedThreads",
      "settledThreads",
    ]) {
      expect(sidebar).toContain(`<SidebarV2SectionMarkRead threads={${threads}} now={snoozeNow}`);
    }
    expect(sidebar).toContain("holds={completedHolds}");
    expect(sidebar).toContain(
      "markReadItem={ <SidebarV2MarkReadMenuItem threads={section.allThreads}",
    );
    for (const hosts of ["sprintThreads", "coordinatorThreads"]) {
      expect(sidebar).toContain(`<SidebarV2HostsMarkRead hosts={${hosts}} threads={threads}`);
    }
  });

  it("gives a Threads panel's sections the button, over the rows they list", () => {
    const panel = read("../custom/bots/BotThreadsPanel.tsx");
    expect(panel).toContain("<BotThreadsSectionMarkRead");
    expect(panel).toContain("isUnreadMark(card.kind) ? [thread] : []");
  });

  it("reads each host's family, so children the shell leaves out are marked too", () => {
    expect(read("../custom/hostChildThreads.ts")).toContain(
      "threadFamilies.omittedRowsAtom(environmentId, threadId)",
    );
  });
});
