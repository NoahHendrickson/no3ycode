/** Runs refreshSprintRules for each listed sprint, once a session and after a rename — see
    `#fork-sprint-rules-refresh` — then keepSprintTile (`#fork-sprint-tiles`), which reads the
    PROJECTS.md the refresh may have just added. */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";

import { liveShellEnvironmentIdsAtom } from "~/state/shell";

import { quietFolderFiles } from "../hostFolderFiles";
import { useRefreshFolderRules } from "../useRefreshFolderRules";
import { refreshSprintRules } from "./refreshSprintRules";
import { keepSprintTile } from "./sprintTileMaker";

interface RefreshableSprint {
  readonly environmentId: EnvironmentId;
  readonly id: string;
  readonly title: string;
  readonly projectId: string;
  readonly worktreePath: string | null;
}

/** `projectByKey` is keyed `environmentId:projectId`; a sprint whose project has not loaded yet
    waits for a later render, as does one still listed from the cache, whose title may be an old name. */
export function useRefreshSprintRules(
  sprints: ReadonlyArray<RefreshableSprint>,
  projectByKey: ReadonlyMap<string, { readonly title: string; readonly workspaceRoot: string }>,
): void {
  const liveEnvironmentIds = useAtomValue(liveShellEnvironmentIdsAtom);
  useRefreshFolderRules(sprints, (sprint, registry) => {
    if (!liveEnvironmentIds.has(sprint.environmentId)) return null;
    const project = projectByKey.get(`${sprint.environmentId}:${sprint.projectId}`);
    if (sprint.worktreePath === null || project === undefined) return null;
    const folder = { environmentId: sprint.environmentId, cwd: sprint.worktreePath };
    return async () => {
      await refreshSprintRules(quietFolderFiles(registry, folder), {
        name: sprint.title,
        threadId: sprint.id,
        projectId: sprint.projectId,
        projectTitle: project.title,
        projectRoot: project.workspaceRoot,
        folderPath: folder.cwd,
      });
      await keepSprintTile(registry, { folder, baseProjectId: sprint.projectId });
    };
  });
}
