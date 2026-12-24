// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/** Fork guard — see `.fork/customizations.yaml#fork-sidebar-profiles`. */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import {
  SPRINT_TILE_VERSION,
  type SprintFaviconTile,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { EnvironmentId, ProjectId, type ProjectReadFileResult } from "@t3tools/contracts";
import {
  FORK_BOT_THREAD_TAG,
  FORK_BOT_WORK_TAG_PREFIX,
  FORK_SPRINT_TAG,
} from "@t3tools/shared/forkBotTags";
import { describe, expect, it } from "vite-plus/test";

import { filterSidebarV2VisibleThreads } from "../custom/forkSidebarVisibleThreads";
import { drawFolderTile, folderTileSource } from "../custom/sidebarProfile/folderTileDrawn";
import {
  folderTileColumns,
  hasFolderTiles,
  orderFolderTiles,
  visibleFolderTiles,
} from "../custom/sidebarProfile/folderTiles.logic";
import { makeThreadFixture } from "../test-fixtures";
import type { Thread } from "../types";

const read = (path: string) =>
  NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(path, import.meta.url)), "utf8");

const AT = "2026-12-21T12:00:00.000Z";

function thread(id: string, tags: ReadonlyArray<string> = [], overrides: Partial<Thread> = {}) {
  const base = makeThreadFixture({ id: id as Thread["id"], ...overrides });
  return { ...base, source: { ...base.source, tags } };
}

const LEAD = [FORK_BOT_THREAD_TAG, FORK_SPRINT_TAG];
const workOf = (lead: string) => [`${FORK_BOT_WORK_TAG_PREFIX}${lead}`];

const environmentId = EnvironmentId.make("environment-test");

function folder(name: string, overrides: { pinned?: boolean; isScratch?: true } = {}) {
  const id = ProjectId.make(name);
  return {
    id,
    title: name,
    createdAt: AT,
    updatedAt: AT,
    projectKey: `key:${name}`,
    displayName: name,
    pinned: false,
    memberProjectRefs: [{ environmentId, projectId: id }],
    ...overrides,
  };
}

const messageIn = (name: string, day: number) =>
  makeThreadFixture({
    id: `${name}-${day}` as Thread["id"],
    environmentId,
    projectId: ProjectId.make(name),
    latestUserMessageAt: `2026-12-0${day}T12:00:00.000Z`,
  });

describe("fork guard: fork-sidebar-profiles", () => {
  it("lists no project's thread in Threads, pinned or waiting on you, and Projects as before", () => {
    const threads = [
      thread("mine"),
      thread("lead", LEAD, { hasPendingUserInput: true }),
      thread("lead-work", workOf("lead"), { hasPendingApprovals: true }),
      thread("lead-pinned", workOf("lead"), { pinnedAt: AT }),
      thread("archived-lead", LEAD, { archivedAt: AT }),
      thread("archived-lead-work", workOf("archived-lead")),
    ];
    const ids = (rows: ReadonlyArray<Thread>) => rows.map((row) => row.id);
    expect(
      ids(filterSidebarV2VisibleThreads(threads, null, new Set(), undefined, undefined, false)),
    ).toEqual(["mine", "archived-lead-work"]);
    expect(ids(filterSidebarV2VisibleThreads(threads, null, new Set()))).toEqual([
      "mine",
      "lead-pinned",
      "archived-lead-work",
    ]);
  });

  it("gives every folder but No folder a tile, pinned first, then by your last message", () => {
    const folders = [
      folder("quiet"),
      folder("older"),
      folder("newer"),
      folder("scratch", { isScratch: true }),
      folder("kept", { pinned: true }),
    ];
    expect(
      orderFolderTiles(folders, [messageIn("older", 1), messageIn("newer", 2)]).map(
        (group) => group.displayName,
      ),
    ).toEqual(["kept", "newer", "older", "quiet"]);
    expect(hasFolderTiles(folders)).toBe(true);
    expect(hasFolderTiles([folder("scratch", { isScratch: true })])).toBe(false);
  });

  it("draws a customised project tile, else the folder's automatic one, else initials", () => {
    const FAVICON: SprintFaviconTile = {
      version: SPRINT_TILE_VERSION,
      kind: "glyph",
      color: "#2f5bff",
      image: "data:image/png;base64,AAAA",
      source: { projectId: "folder", revision: "1" },
    };
    const PICKED = { ...FAVICON, kind: "art", fill: "#61ba3b", markKind: "art", markScale: 0.9 };
    const saved = (tile: object, title = "My Site") => ({
      title,
      file: {
        exists: true,
        truncated: false,
        contents: JSON.stringify(tile),
      } as ProjectReadFileResult,
    });
    type Saved = { title: string; file: ProjectReadFileResult | undefined };
    const draw = (
      projects: ReadonlyArray<Saved>,
      artwork: SprintFaviconTile | null | undefined,
      onRead: (title: string) => void = () => {},
    ) =>
      drawFolderTile(
        "Dev Repo",
        projects,
        (project) => {
          onRead(project.title);
          return project.file;
        },
        (markKind) => artwork && { ...artwork, kind: markKind ?? artwork.kind },
      );

    expect(
      draw([saved(FAVICON), saved(PICKED), saved({ ...PICKED, fill: "#b91c1c" })], null),
    ).toEqual({ tile: PICKED, monogram: "MS" });
    expect(draw([saved({ ...FAVICON, color: "#111111" })], FAVICON)?.tile).toEqual(FAVICON);
    expect(draw([], null)).toMatchObject({ tile: { kind: "monogram" }, monogram: "DR" });
    // Not known yet, or the machine is out of reach: the folder's own icon, never initials.
    expect(draw([], undefined)).toBeNull();
    const loading = { title: "Loading", file: undefined };
    expect(draw([loading, saved(PICKED)], FAVICON)).toBeNull();
    const read: string[] = [];
    const drawn = draw([saved(PICKED), loading], FAVICON, (title) => read.push(title));
    expect(drawn?.tile).toEqual(PICKED);
    // The files after the one drawn are never asked for.
    expect(read).toEqual(["My Site"]);

    const picks = { fill: "#61ba3b", markKind: "art" };
    const initials = saved({ version: SPRINT_TILE_VERSION, kind: "monogram", ...picks });
    expect(draw([initials], FAVICON)?.tile).toEqual({ ...FAVICON, ...picks, kind: "art" });
    expect(draw([initials], null)).toMatchObject({
      tile: { kind: "monogram", fill: "#61ba3b" },
      monogram: "MS",
    });
  });

  it("looks at the projects on the folder's own machine first", () => {
    const at = {
      environmentId,
      id: ProjectId.make("folder"),
      workspaceRoot: "/folder",
      displayName: "Dev Repo",
      faviconPath: null,
    };
    const project = (worktreePath: string, on = environmentId) => ({
      environmentId: on,
      title: worktreePath,
      worktreePath,
    });
    const projects = [
      project("/remote", EnvironmentId.make("another-machine")),
      project("/older"),
      project("/newer"),
    ];
    expect(folderTileSource(at, projects).projects.map((entry) => entry.worktreePath)).toEqual([
      "/older",
      "/newer",
      "/remote",
    ]);
  });

  it("holds the tiles to the rows picked until More opens them", () => {
    const folders = Array.from({ length: 9 }, (_, index) => index);
    const twoRows = { rows: "2", columns: 4, expanded: false } as const;
    expect(visibleFolderTiles(folders.slice(0, 8), twoRows)).toEqual({
      shown: folders.slice(0, 8),
      toggle: false,
    });
    expect(visibleFolderTiles(folders, twoRows)).toEqual({
      shown: folders.slice(0, 7),
      toggle: true,
    });
    expect(visibleFolderTiles(folders, { ...twoRows, expanded: true })).toEqual({
      shown: folders,
      toggle: true,
    });
    expect(visibleFolderTiles(folders, { ...twoRows, rows: "all" })).toEqual({
      shown: folders,
      toggle: false,
    });
  });

  it("puts fewer tiles across a sidebar too narrow for them", () => {
    expect(folderTileColumns("medium", null)).toBe(4);
    expect(folderTileColumns("medium", 284)).toBe(4);
    expect(folderTileColumns("medium", 192)).toBe(3);
    expect(folderTileColumns("small", 192)).toBe(4);
    expect(folderTileColumns("large", 40)).toBe(1);
  });

  it("heads each folder's group with the folder's tile", () => {
    const sidebar = read("../components/Sidebar.tsx");
    expect(sidebar).toMatch(
      /headerFolder && hasFolderTile\(headerFolder\) \? \(\s*<FolderMark\s+folder=\{headerFolder\}/u,
    );
  });

  it("is wired into the sidebar and sits directly left of Settings in the footer", () => {
    const sidebar = read("../components/Sidebar.tsx");
    expect(sidebar).toContain('newSprintShown={modePolicy.leadSection === "projects"}');
    // The folder header's own plus, so both start a thread the same way; a folder the scope hides
    // widens it first, or its draft would have no row.
    expect(sidebar).toMatch(
      /if \(!projectScopeKeys\.has\(projectKey\)\) setProjectScopeKeys\(EMPTY_PROJECT_SCOPE\);\s*handleNewThreadInProject\(projectKey\);/u,
    );
    expect(sidebar).toMatch(/<FolderTiles[^>]*onStart=\{startInFolder\}/u);
    expect(sidebar).toMatch(
      /isSettled,(?:\s*\/\*[^*]*\*\/)*\s*modePolicy\.pinnedProjectWorkLists,/u,
    );
    expect(read("../components/sidebar/SidebarChrome.tsx")).toMatch(
      /<SidebarProfileMenu \/>\s*\{\/\* fork:end fork-sidebar-profiles \*\/\}\s*<SidebarUtilityItem\s*icon=\{\s*<>\s*<SettingsIcon \/>/u,
    );
  });
});
