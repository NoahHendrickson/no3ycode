import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  coordinatorTilePath,
  decodeSprintTileChoices,
  SPRINT_TILE_HEIGHT,
  SPRINT_TILE_NO_FILE,
  type SprintTileChoices,
  sprintMonogramTile,
} from "@t3tools/client-runtime/fork-sprint-tile";
import type { ProjectFaviconTarget } from "@t3tools/client-runtime/project-favicon-cache";
import { projectFaviconResource, resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthOrchestrationOperateScope,
} from "@t3tools/contracts";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as Effect from "effect/Effect";
import { AsyncResult, Atom } from "effect/reactivity";
import { useContext } from "react";

import { subscribeDocumentReturn } from "~/lib/documentActivity";
import { assetEnvironment } from "~/state/assets";
import { useProject } from "~/state/entities";
import { projectEnvironment } from "~/state/projects";
import { serverEnvironment } from "~/state/server";
import { environmentSession, useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { SprintTilePicker } from "../sprints/SprintTilePicker";
import { SprintTileMark } from "../sprints/SprintTile";
import { repositoryTile, setCoordinatorTileChoices } from "../sprints/sprintTileMaker";

const documentReturn = Atom.readable<number>((get) => {
  let count = 0;
  get.addFinalizer(subscribeDocumentReturn(() => get.setSelf(++count)));
  return count;
});

const choicesFile = Atom.family((target: Parameters<typeof projectEnvironment.readFile>[0]) =>
  projectEnvironment.readFile(target).pipe(Atom.makeRefreshOnSignal(documentReturn)),
);

type TileSource = ProjectFaviconTarget & {
  readonly id: string;
  readonly markKind: SprintTileChoices["markKind"];
};

// Share lookup and canvas work across coordinators using the same artwork.
const tileAtom = Atom.family((project: TileSource | null) =>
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
      try: () => repositoryTile(project.id, url, project.markKind),
      catch: () => "unavailable" as const,
    });
  }).pipe(Atom.setIdleTTL(5 * 60_000), Atom.withLabel("coordinator-repository-tile")),
);

type Coordinator = Pick<EnvironmentThreadShell, "id" | "environmentId" | "projectId">;

function useCoordinatorTileDrawn({ environmentId, projectId, id }: Coordinator) {
  const project = useProject(scopeProjectRef(environmentId, projectId));
  const canRead = useEnvironmentScope(environmentId, AuthFilesystemReadScope);
  const cwd = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
    (config) => config?.scratchWorkspaceRoot,
  );
  const relativePath = coordinatorTilePath(id);
  const file = useAtomValue(
    cwd && canRead
      ? choicesFile({ environmentId, input: { cwd, relativePath, allowMissing: true } })
      : SPRINT_TILE_NO_FILE,
  );
  const choices = decodeSprintTileChoices(
    AsyncResult.getOrElse(file, () => null)?.contents ?? null,
  );
  const name = project?.title ?? "";
  const result = useAtomValue(
    tileAtom(
      project && project.projectIcon == null
        ? {
            environmentId: project.environmentId,
            id: project.id,
            cwd: project.workspaceRoot,
            faviconPath: project.faviconPath,
            markKind: choices.markKind,
          }
        : null,
    ),
  );
  const tile = {
    ...(AsyncResult.getOrElse(result, () => null) ?? sprintMonogramTile(name)),
    ...choices,
  };
  return { tile, monogram: projectMonogram(name), cwd: canRead ? cwd : null };
}

export function CoordinatorHeaderTile({ thread }: { readonly thread: Coordinator }) {
  const { tile, monogram, cwd } = useCoordinatorTileDrawn(thread);
  const { environmentId } = thread;
  const registry = useContext(RegistryContext);
  const canWrite = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const openScratch = useAtomCommand(projectEnvironment.openScratch);
  const save =
    !cwd || !canWrite || !canOperate
      ? null
      : async (patch: SprintTileChoices) => {
          const scratch = await openScratch({ environmentId, input: {} });
          if (scratch._tag !== "Success") throw new Error("Could not open scratch storage.");
          await setCoordinatorTileChoices(registry, { environmentId, cwd }, thread.id, patch);
        };
  return <SprintTilePicker tile={tile} monogram={monogram} onChange={save} />;
}

export function CoordinatorTile(props: {
  readonly thread: Coordinator;
  readonly size?: number;
  readonly className?: string;
}) {
  const { tile, monogram } = useCoordinatorTileDrawn(props.thread);
  return (
    <SprintTileMark
      tile={tile}
      monogram={monogram}
      size={props.size ?? SPRINT_TILE_HEIGHT}
      {...(props.className ? { className: props.className } : {})}
    />
  );
}
