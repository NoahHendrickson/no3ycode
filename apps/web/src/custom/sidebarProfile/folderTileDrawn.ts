/** What a folder's tile in the Threads profile draws — see
    `.fork/customizations.yaml#fork-sidebar-profiles`. */
import {
  hasSprintTileChoices,
  type SprintFaviconTile,
  sprintMonogramTile,
  type SprintTileDrawn,
  sprintTileToDraw,
} from "@t3tools/client-runtime/fork-sprint-tile";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ProjectReadFileResult } from "@t3tools/contracts";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

import { type RepositoryTileProject, repositoryTileAtom } from "../sprints/repositoryTileAtom";
import { sprintTileFileAtom } from "../sprints/SprintTile";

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

/** Null when the owner picked an icon that is not artwork (an emoji, a symbol, letters): the tile
    shows that icon itself. */
export function folderTileSource(
  folder: Pick<
    SidebarProjectSnapshot,
    "environmentId" | "id" | "workspaceRoot" | "faviconPath" | "projectIcon" | "displayName"
  >,
  projects: ReadonlyArray<FolderProject>,
): FolderTileSource | null {
  if (folder.projectIcon != null) return null;
  // The machine the folder's own icon comes from goes first, so another one's project cannot
  // change the tile as it connects.
  const here = (project: FolderProject) => project.environmentId === folder.environmentId;
  return {
    name: folder.displayName,
    folder: {
      environmentId: folder.environmentId,
      id: folder.id,
      cwd: folder.workspaceRoot,
      faviconPath: folder.faviconPath,
    },
    projects: [...projects.filter(here), ...projects.filter((project) => !here(project))].map(
      ({ environmentId, title, worktreePath }) => ({ environmentId, title, worktreePath }),
    ),
  };
}

/** The first tile the owner customised among the folder's projects, else the one made from the
    folder's favicon, else its initials. A `file` still loading and artwork not yet known are
    undefined; the tile is null while one of them could still change it. */
export function drawFolderTile(
  name: string,
  projects: ReadonlyArray<{
    readonly title: string;
    readonly file: ProjectReadFileResult | null | undefined;
  }>,
  artwork: () => SprintFaviconTile | null | undefined,
): FolderTileDrawn | null {
  let picked: FolderTileDrawn | undefined;
  for (const { title, file } of projects) {
    if (file === undefined) return null;
    const tile = sprintTileToDraw(file, title);
    if (!hasSprintTileChoices(tile)) continue;
    picked = { tile, monogram: projectMonogram(title) };
    break;
  }
  if (picked !== undefined && picked.tile.kind !== "monogram") return picked;
  const made = artwork();
  if (made === undefined) return null;
  const initials = picked ?? { tile: sprintMonogramTile(name), monogram: projectMonogram(name) };
  if (made === null) return initials;
  // A project's tile can lag behind its folder's new icon: its initials go, its colour stays.
  const { fill, markScale } = initials.tile;
  return { ...initials, tile: { ...made, fill, markScale } };
}

export const folderTileAtom = Atom.family((source: FolderTileSource | null) =>
  Atom.make((get) =>
    source === null
      ? null
      : drawFolderTile(
          source.name,
          source.projects.map((project) => {
            const read = get(sprintTileFileAtom(project));
            // Another machine may take long to connect, so its project never holds the tile back.
            const loading =
              (AsyncResult.isInitial(read) || read.waiting) &&
              Option.isNone(AsyncResult.value(read)) &&
              project.worktreePath !== null &&
              project.environmentId === source.folder.environmentId;
            return {
              title: project.title,
              file: loading ? undefined : AsyncResult.getOrElse(read, () => null),
            };
          }),
          () =>
            Option.getOrUndefined(
              AsyncResult.value(get(repositoryTileAtom({ ...source.folder, markKind: undefined }))),
            ),
        ),
  ).pipe(Atom.withLabel("fork-folder-tile")),
);
