import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { SPRINT_TILE_HEIGHT, sprintMonogramTile } from "@t3tools/client-runtime/fork-sprint-tile";
import type { ProjectFaviconTarget } from "@t3tools/client-runtime/project-favicon-cache";
import { projectFaviconResource, resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as Effect from "effect/Effect";
import { AsyncResult, Atom } from "effect/reactivity";

import { assetEnvironment } from "~/state/assets";
import { useProject } from "~/state/entities";
import { environmentSession } from "~/state/session";
import { SprintTileMark } from "../sprints/SprintTile";
import { repositoryTile } from "../sprints/sprintTileMaker";

// Share lookup and canvas work across the header and all coordinators in the same folder.
const tileAtom = Atom.family((project: (ProjectFaviconTarget & { readonly id: string }) | null) =>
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
    if (result._tag !== "Success") return Effect.succeed(null);
    const url = resolveAssetUrl(connection.value.httpBaseUrl, result.value.relativeUrl);
    if (!url) return Effect.succeed(null);
    return Effect.tryPromise({
      try: () => repositoryTile(project.id, url),
      catch: () => "unavailable" as const,
    });
  }).pipe(Atom.setIdleTTL(5 * 60_000), Atom.withLabel("coordinator-repository-tile")),
);

export function CoordinatorTile(props: {
  readonly thread: Pick<EnvironmentThreadShell, "environmentId" | "projectId">;
  readonly size?: number;
  readonly className?: string;
}) {
  const project = useProject(scopeProjectRef(props.thread.environmentId, props.thread.projectId));
  const name = project?.title ?? "";
  const result = useAtomValue(
    tileAtom(
      project && project.projectIcon == null
        ? {
            environmentId: project.environmentId,
            id: project.id,
            cwd: project.workspaceRoot,
            faviconPath: project.faviconPath,
          }
        : null,
    ),
  );
  const tile = AsyncResult.getOrElse(result, () => null) ?? sprintMonogramTile(name);
  return (
    <SprintTileMark
      tile={tile}
      monogram={projectMonogram(name)}
      size={props.size ?? SPRINT_TILE_HEIGHT}
      {...(props.className ? { className: props.className } : {})}
    />
  );
}
