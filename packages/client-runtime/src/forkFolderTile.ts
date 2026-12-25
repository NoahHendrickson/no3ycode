/** What a folder's tile draws — see `.fork/customizations.yaml#fork-sidebar-profiles`, shared with
    iOS, whose folder headers draw the same tiles (`no3y-thread-grouping`). */
import type { AssetCreateUrlResult } from "@t3tools/contracts/assets";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import {
  hasSprintTileChoices,
  type SprintFaviconTile,
  type SprintTileChoices,
  sprintMonogramTile,
  type SprintTileDrawn,
  sprintTileToDraw,
} from "./forkSprintTile.ts";
import { listSidebarSprints } from "./forkSprintThreads.ts";
import type { ProjectFaviconTarget } from "./projectFaviconCache.ts";
import { resolveAssetUrl } from "./state/assets.ts";
import type { EnvironmentProject, EnvironmentThreadShell } from "./state/models.ts";

type FolderMembers = ReadonlyArray<Pick<EnvironmentProject, "environmentId" | "id">>;
type FolderProject = Pick<EnvironmentThreadShell, "environmentId" | "title" | "worktreePath">;
type TileFolder = ProjectFaviconTarget & { readonly id: string };

export interface FolderTileSource {
  readonly name: string;
  readonly folder: TileFolder;
  /** In the order their tiles are looked at. */
  readonly projects: ReadonlyArray<FolderProject>;
}

export interface FolderTileDrawn {
  readonly tile: SprintTileDrawn;
  readonly monogram: string;
}

/** Looks up a folder's projects (sprints in code) among `threads`, oldest first. */
export function folderProjects(
  threads: ReadonlyArray<EnvironmentThreadShell>,
): (members: FolderMembers) => EnvironmentThreadShell[] {
  const projects = listSidebarSprints(threads);
  return (members) =>
    projects.filter((project) =>
      members.some(
        (member) =>
          member.environmentId === project.environmentId && member.id === project.projectId,
      ),
    );
}

export function folderTileSource(
  name: string,
  folder: Pick<EnvironmentProject, "environmentId" | "id" | "workspaceRoot" | "faviconPath">,
  projects: ReadonlyArray<FolderProject>,
): FolderTileSource {
  const here = (project: FolderProject) => project.environmentId === folder.environmentId;
  return {
    name,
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

/** What asks a folder's machine for its icon file, for each client's own `createUrl`. */
export const folderIconRequest = ({ environmentId, cwd, faviconPath }: ProjectFaviconTarget) => ({
  environmentId,
  input: {
    resource: {
      _tag: "project-favicon" as const,
      cwd,
      ...(faviconPath ? { path: faviconPath } : {}),
    },
  },
});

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

/** Each folder's tile, live, over the client's own connections and image drawing. */
export function createFolderTileAtom<AssetError, FileError>(client: {
  readonly connectionAtom: (
    environmentId: EnvironmentId,
  ) => Atom.Atom<Option.Option<{ readonly httpBaseUrl: string }>>;
  readonly iconAssetAtom: (
    folder: ProjectFaviconTarget,
  ) => Atom.Atom<AsyncResult.AsyncResult<AssetCreateUrlResult, AssetError>>;
  readonly tileFileAtom: (
    project: FolderProject,
  ) => Atom.Atom<AsyncResult.AsyncResult<ProjectReadFileResult | null, FileError>>;
  /** The favicon at `url` as a tile, null when it shows nothing usable. */
  readonly makeTile: (
    projectId: string,
    url: string,
    markKind: SprintTileChoices["markKind"],
  ) => Promise<SprintFaviconTile | null>;
}) {
  const artworkAtom = Atom.family(
    (folder: TileFolder & { readonly markKind: SprintTileChoices["markKind"] }) =>
      Atom.make((get) => {
        const connection = get(client.connectionAtom(folder.environmentId));
        const result = get(client.iconAssetAtom(folder));
        // Keep the drawn tile while reconnecting, even when the new route yields the same URL.
        if (connection._tag === "None" || result.waiting) return Effect.never;
        // A failed lookup is not a folder without a favicon: only that succeeds with null.
        if (result._tag !== "Success") return Effect.fail("unavailable" as const);
        const url = resolveAssetUrl(connection.value.httpBaseUrl, result.value.relativeUrl);
        if (!url) return Effect.fail("unavailable" as const);
        return Effect.tryPromise({
          try: () => client.makeTile(folder.id, url, folder.markKind),
          catch: () => "unavailable" as const,
        });
      }).pipe(Atom.setIdleTTL(5 * 60_000), Atom.withLabel("fork-folder-tile-artwork")),
  );
  return Atom.family((source: FolderTileSource) =>
    Atom.make((get) =>
      drawFolderTile(
        source.name,
        source.projects,
        (project) => {
          const read = get(client.tileFileAtom(project));
          const file = Option.getOrNull(AsyncResult.value(read));
          // Another machine may take long to connect, so its project never holds the tile back.
          const waited = project.environmentId === source.folder.environmentId;
          const loading = AsyncResult.isInitial(read) || read.waiting;
          return file === null && waited && loading ? undefined : file;
        },
        (markKind) =>
          Option.getOrUndefined(
            AsyncResult.value(get(artworkAtom({ ...source.folder, markKind }))),
          ),
      ),
    ).pipe(Atom.withLabel("fork-folder-tile")),
  );
}
