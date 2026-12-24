import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  coordinatorTilePath,
  decodeSprintTileChoices,
  SPRINT_TILE_HEIGHT,
  SPRINT_TILE_NO_FILE,
  type SprintFaviconTile,
  type SprintTileChoices,
  sprintMonogramTile,
} from "@t3tools/client-runtime/fork-sprint-tile";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthOrchestrationOperateScope,
} from "@t3tools/contracts/auth";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { useContext } from "react";

import { subscribeDocumentReturn } from "~/lib/documentActivity";
import { useProject } from "~/state/entities";
import { environmentPresentations } from "~/state/presentation";
import { projectEnvironment } from "~/state/projects";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { SprintTilePicker, useTileSaver } from "../sprints/SprintTilePicker";
import { SprintTileMark } from "../sprints/SprintTile";
import { type RepositoryTileProject, repositoryTileAtom } from "../sprints/repositoryTileAtom";
import { setCoordinatorTileChoices } from "../sprints/sprintTileMaker";

// A single tab return can fire both visibilitychange and focus.
const documentReturn = Atom.readable<number>((get) => {
  let count = 0;
  get.addFinalizer(subscribeDocumentReturn(() => get.setSelf(++count)));
  return count;
}).pipe(Atom.debounce(100));

const choicesFile = Atom.family((target: Parameters<typeof projectEnvironment.readFile>[0]) =>
  projectEnvironment.readFile(target).pipe(Atom.makeRefreshOnSignal(documentReturn)),
);

const coordinatorTile = Atom.family(
  ({
    project,
    file,
  }: {
    readonly project: RepositoryTileProject | null;
    readonly file: ReturnType<typeof choicesFile> | typeof SPRINT_TILE_NO_FILE;
  }) =>
    Atom.make((get) => {
      const stored = get(file);
      const choices = decodeSprintTileChoices(
        AsyncResult.getOrElse(stored, () => null)?.contents ?? null,
      );
      const loadingChoices = stored._tag === "Initial";
      const result = get(
        repositoryTileAtom(
          project && !loadingChoices ? { ...project, markKind: choices.markKind } : null,
        ),
      );
      // A new art mode starts a new canvas request. Keep this coordinator's last image until it settles.
      const artwork =
        result._tag === "Initial" || loadingChoices
          ? (Option.getOrNull(get.self<{ artwork: SprintFaviconTile | null }>())?.artwork ?? null)
          : AsyncResult.getOrElse(result, () => null);
      return { artwork, choices };
    }),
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
  const { artwork, choices } = useAtomValue(
    coordinatorTile({
      file:
        cwd && canRead
          ? choicesFile({ environmentId, input: { cwd, relativePath, allowMissing: true } })
          : SPRINT_TILE_NO_FILE,
      project:
        project && project.projectIcon == null
          ? {
              environmentId: project.environmentId,
              id: project.id,
              cwd: project.workspaceRoot,
              faviconPath: project.faviconPath,
            }
          : null,
    }),
  );
  const name = project?.title ?? "";
  const tile = { ...(artwork ?? sprintMonogramTile(name)), ...choices };
  return { tile, monogram: projectMonogram(name), cwd: canRead ? cwd : null };
}

export function CoordinatorHeaderTile({ thread }: { readonly thread: Coordinator }) {
  const { tile, monogram, cwd } = useCoordinatorTileDrawn(thread);
  const { environmentId } = thread;
  const registry = useContext(RegistryContext);
  const canWrite = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const phase = useAtomValue(environmentPresentations.connectionPhaseAtom(environmentId));
  const openScratch = useAtomCommand(projectEnvironment.openScratch, { reportFailure: false });
  const saver = useTileSaver(
    !cwd || !canWrite || !canOperate || phase !== "connected"
      ? null
      : async (patch: SprintTileChoices) => {
          const scratch = await openScratch({ environmentId, input: {} });
          if (scratch._tag !== "Success") throw new Error("Could not open scratch storage.");
          await setCoordinatorTileChoices(registry, { environmentId, cwd }, thread.id, patch);
        },
  );
  return <SprintTilePicker tile={tile} monogram={monogram} saver={saver} />;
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
