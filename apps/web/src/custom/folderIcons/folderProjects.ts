/** The projects (sprints in code) based in a folder — see `.fork/customizations.yaml#fork-folder-icons`. */
import { RegistryContext } from "@effect/atom-react";
import { listSidebarSprints } from "@t3tools/client-runtime/fork-sprint-threads";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useContext } from "react";

import type { ProjectGroupUpdate } from "~/hooks/useProjectGroupUpdate";
import type { SidebarProjectGroupMember } from "~/sidebarProjectGrouping";
import { readThreadShells, useThreadShells } from "~/state/entities";

import { keepSprintTile } from "../sprints/sprintTileMaker";

type FolderMembers = ReadonlyArray<Pick<SidebarProjectGroupMember, "environmentId" | "id">>;

export function useFolderProjects() {
  return folderProjects(useThreadShells());
}

/** Looks up a folder's projects among `threads`, oldest first. */
export function folderProjects(
  threads: ReadonlyArray<EnvironmentThreadShell>,
): (members: FolderMembers) => EnvironmentThreadShell[] {
  const projects = listSidebarSprints(threads);
  return (members) => basedIn(projects, members);
}

function basedIn(projects: ReadonlyArray<EnvironmentThreadShell>, members: FolderMembers) {
  return projects.filter((project) =>
    members.some(
      (member) => member.environmentId === project.environmentId && member.id === project.projectId,
    ),
  );
}

/** Remakes the tiles of a folder's projects right after its icon changed, instead of at the next
    session's refresh. A tile that cannot be remade now keeps its art until then. */
export function useRemakeFolderTiles() {
  const registry = useContext(RegistryContext);
  return async (
    members: ReadonlyArray<SidebarProjectGroupMember>,
    update: (member: SidebarProjectGroupMember) => ProjectGroupUpdate,
  ) => {
    await Promise.allSettled(
      members.flatMap((member) =>
        basedIn(listSidebarSprints(readThreadShells()), [member]).map((project) =>
          project.worktreePath === null
            ? undefined
            : keepSprintTile(
                registry,
                {
                  folder: { environmentId: project.environmentId, cwd: project.worktreePath },
                  baseProjectId: project.projectId,
                },
                // The folder's own update may not have reached this client yet.
                { ...member, ...update(member) },
              ),
        ),
      ),
    );
  };
}
