/** A folder's favicon as a tile, live: shared by coordinators (`fork-coordinator-threads`) and the
    sidebar's folder tiles (`fork-sidebar-profiles`), so each artwork is looked up and drawn once. */
import type { SprintTileChoices } from "@t3tools/client-runtime/fork-sprint-tile";
import type { ProjectFaviconTarget } from "@t3tools/client-runtime/project-favicon-cache";
import { projectFaviconResource, resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import * as Effect from "effect/Effect";
import { Atom } from "effect/reactivity";

import { assetEnvironment } from "~/state/assets";
import { environmentSession } from "~/state/session";

import { repositoryTile } from "./sprintTileMaker";

export type RepositoryTileProject = ProjectFaviconTarget & { readonly id: string };

type RepositoryTileSource = RepositoryTileProject & {
  readonly markKind: SprintTileChoices["markKind"];
};

export const repositoryTileAtom = Atom.family((project: RepositoryTileSource | null) =>
  Atom.make((get) => {
    if (!project) return Effect.succeed(null);
    const connection = get(environmentSession.preparedConnectionValueAtom(project.environmentId));
    const result = get(
      assetEnvironment.createUrl({
        environmentId: project.environmentId,
        input: { resource: projectFaviconResource(project.cwd, project.faviconPath) },
      }),
    );
    // Keep the drawn tile while reconnecting, even when the new route yields the same URL.
    if (connection._tag === "None" || result.waiting) return Effect.never;
    // A failed lookup is not a folder without a favicon: only that succeeds with null.
    if (result._tag !== "Success") return Effect.fail("unavailable" as const);
    const url = resolveAssetUrl(connection.value.httpBaseUrl, result.value.relativeUrl);
    if (!url) return Effect.fail("unavailable" as const);
    return Effect.tryPromise({
      try: () => repositoryTile(project.id, url, project.markKind),
      catch: () => "unavailable" as const,
    });
  }).pipe(Atom.setIdleTTL(5 * 60_000), Atom.withLabel("fork-repository-tile")),
);
