// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/** Fork guard — see `.fork/customizations.yaml#fork-sidebar-profiles`. */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import {
  SPRINT_TILE_VERSION,
  type SprintFaviconTile,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import {
  FORK_BOT_THREAD_TAG,
  FORK_BOT_WORK_TAG_PREFIX,
  FORK_SPRINT_TAG,
} from "@t3tools/shared/forkBotTags";
import { describe, expect, it } from "vite-plus/test";

import { filterSidebarV2VisibleThreads } from "../custom/forkSidebarVisibleThreads";
import { drawFolderTile, folderTileSource } from "../custom/sidebarProfile/folderTileDrawn";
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
    expect(ids(filterSidebarV2VisibleThreads(threads, null, new Set(), undefined, false))).toEqual([
      "mine",
      "archived-lead-work",
    ]);
    expect(ids(filterSidebarV2VisibleThreads(threads, null, new Set()))).toEqual([
      "mine",
      "lead-pinned",
      "archived-lead-work",
    ]);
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

  it("heads each folder's group with the folder's tile", () => {
    const sidebar = read("../components/Sidebar.tsx");
    expect(sidebar).toContain("tile={folderHeaderTile(");
  });

  it("is wired into the sidebar and sits directly left of Settings in the footer", () => {
    const sidebar = read("../components/Sidebar.tsx");
    expect(sidebar).toContain("newSprintShown={modePolicy.projectsSection}");
    expect(sidebar).toMatch(
      /modePolicy\.listsThread,(?:\s*\/\*[^*]*\*\/)*\s*modePolicy\.pinnedProjectWorkLists,/u,
    );
    expect(read("../components/sidebar/SidebarChrome.tsx")).toMatch(
      /<SidebarProfileMenu \/>\s*\{\/\* fork:end fork-sidebar-profiles \*\/\}\s*<SidebarUtilityItem\s*icon=\{\s*<>\s*<SettingsIcon \/>/u,
    );
  });
});
