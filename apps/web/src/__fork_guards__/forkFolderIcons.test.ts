// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/** Fork guard — see `.fork/customizations.yaml#fork-folder-icons`. */
import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { folderIconSource, hasCustomFolderIcon } from "../custom/folderIcons/folderIcon";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

type Folder = Parameters<typeof folderIconSource>[0];

function folder(icon: Pick<Folder, "faviconPath" | "projectIcon">): Folder {
  const member = { isScratch: false, ...icon };
  return { ...member, memberProjects: [member] } as unknown as Folder;
}

describe("fork guard: fork-folder-icons", () => {
  it("lists every folder's icon and puts project tiles on the folder's page", () => {
    expect(readSibling("../../../../.fork/customizations.yaml")).toContain(
      "- id: fork-folder-icons",
    );
    expect(readSibling("../components/settings/ProjectsSettings.tsx")).toContain("<FolderIconList");
    const panel = readSibling("../components/settings/ProjectSettingsPanel.tsx");
    expect(panel).toContain("<FolderProjectTiles folder={group} />");
    expect(panel).toContain("void remakeFolderTiles(");
  });

  it("tells a chosen icon from an automatic one", () => {
    const chosen = folder({ faviconPath: "/icons/quickcut.svg", projectIcon: null });
    expect(hasCustomFolderIcon(chosen)).toBe(true);
    expect(folderIconSource(chosen, "/icons/quickcut.svg")).toBe("/icons/quickcut.svg");
    expect(folderIconSource(chosen, null)).toBe("/icons/quickcut.svg");

    const automatic = folder({ faviconPath: null, projectIcon: null });
    expect(hasCustomFolderIcon(automatic)).toBe(false);
    expect(folderIconSource(automatic, "favicon.svg")).toBe("favicon.svg, found in the folder");
    expect(folderIconSource(automatic, "")).toBe("Initials, no icon found in the folder");
  });

  it("says when a chosen file is gone", () => {
    const chosen = folder({ faviconPath: "branding/favicon.svg", projectIcon: null });
    expect(folderIconSource(chosen, "branding\\favicon.svg")).toBe("branding/favicon.svg");
    const respelled = folder({ faviconPath: "./branding//old/../favicon.svg", projectIcon: null });
    expect(folderIconSource(respelled, "branding/favicon.svg")).toBe(
      "./branding//old/../favicon.svg",
    );
    expect(folderIconSource(chosen, "public/favicon.svg")).toBe(
      "File not found: branding/favicon.svg",
    );
    expect(folderIconSource(chosen, "")).toBe("File not found: branding/favicon.svg");
  });
});
