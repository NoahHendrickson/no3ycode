/** What a folder's tile in the Threads profile draws — see
    `.fork/customizations.yaml#fork-sidebar-profiles`. */
import {
  hasSprintTileChoices,
  type SprintFaviconTile,
  type SprintTileChoices,
  sprintMonogramTile,
  type SprintTileDrawn,
  sprintTileToDraw,
} from "@t3tools/client-runtime/fork-sprint-tile";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

import { type RepositoryTileProject, repositoryTileAtom } from "../sprints/repositoryTileAtom";
import { sprintTileFileAtom } from "../sprints/sprintTileFile";

type FolderProject = Pick<EnvironmentThreadShell, "environmentId" | "title" | "worktreePath">;

interface FolderTileSource {
  readonly name: string;
  readonly folder: RepositoryTileProject;
  /** In the order their tiles are looked at. */
  readonly projects: ReadonlyArray<FolderProject>;
}

export interface FolderTileDrawn {
  readonly tile: SprintTileDrawn;
  readonly monogram: string;
}

export function folderTileSource(
  folder: Pick<
    SidebarProjectSnapshot,
    "environmentId" | "id" | "workspaceRoot" | "faviconPath" | "displayName"
  >,
  projects: ReadonlyArray<FolderProject>,
): FolderTileSource {
  const here = (project: FolderProject) => project.environmentId === folder.environmentId;
  return {
    name: folder.displayName,
    folder: {
      environmentId: folder.environmentId,
      id: folder.id,
      cwd: folder.workspaceRoot,
      faviconPath: folder.faviconPath,
    },
    // Another machine's project counts only when none on the folder's own machine is customised.
    projects: [...projects.filter(here), ...projects.filter((project) => !here(project))].map(
      ({ environmentId, title, worktreePath }) => ({ environmentId, title, worktreePath }),
    ),
  };
}

/** The first tile the owner customised among the folder's projects, else the one made from the
    folder's favicon, else its initials. Both readers return undefined while loading, and the tile
    is null while that could still change it. They run only when reached, since each one starts a
    request: a project's file until one is customised, the artwork when no stored art is used. */
export function drawFolderTile<Project extends { readonly title: string }>(
  name: string,
  projects: ReadonlyArray<Project>,
  readFile: (project: Project) => ProjectReadFileResult | null | undefined,
  readArtwork: (markKind: SprintTileChoices["markKind"]) => SprintFaviconTile | null | undefined,
): FolderTileDrawn | null {
  let initials: FolderTileDrawn = {
    tile: sprintMonogramTile(name),
    monogram: projectMonogram(name),
  };
  for (const project of projects) {
    const file = readFile(project);
    if (file === undefined) return null;
    const tile = sprintTileToDraw(file, project.title);
    if (!hasSprintTileChoices(tile)) continue;
    const drawn = { tile, monogram: projectMonogram(project.title) };
    if (tile.kind !== "monogram") return drawn;
    initials = drawn;
    break;
  }
  // A project's tile can lag behind its folder's new icon: its initials go, its choices stay.
  const { fill, markKind, markScale } = initials.tile;
  const artwork = readArtwork(markKind);
  if (artwork === undefined) return null;
  if (artwork === null) return initials;
  return { ...initials, tile: { ...artwork, fill, markKind, markScale } };
}

export const folderTileAtom = Atom.family((source: FolderTileSource) =>
  Atom.make((get) =>
    drawFolderTile(
      source.name,
      source.projects,
      (project) => {
        const read = get(sprintTileFileAtom(project));
        const file = Option.getOrNull(AsyncResult.value(read));
        // Another machine may take long to connect, so its project never holds the tile back.
        const waited = project.environmentId === source.folder.environmentId;
        const loading = AsyncResult.isInitial(read) || read.waiting;
        return file === null && waited && loading ? undefined : file;
      },
      (markKind) =>
        Option.getOrUndefined(
          AsyncResult.value(get(repositoryTileAtom({ ...source.folder, markKind }))),
        ),
    ),
  ).pipe(Atom.withLabel("fork-folder-tile")),
);
