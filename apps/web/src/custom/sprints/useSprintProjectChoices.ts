/** The project menu's rows for a sprint, in the New sprint dialog and a sprint's settings — see
    `.fork/customizations.yaml#fork-sprints`. */
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";

import { rankRecentProjectEntries } from "~/components/Sidebar.logic";
import { useProjectPin } from "~/hooks/useProjectGroupUpdate";
import { useScratchProject } from "~/hooks/useScratchProject";
import { useSidebarProjectGroups } from "~/hooks/useSidebarProjectGroups";
import type { SidebarProjectGroupMember, SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useProjects, useQuietThreadShells } from "~/state/entities";

import type { DraftProjectMenuChoices } from "../useDraftProjectChoices";

export const projectKeyOf = (project: Pick<EnvironmentProject, "environmentId" | "id">) =>
  scopedProjectKey(scopeProjectRef(project.environmentId, project.id));

/** A project's row in the new agent project menu. Keyed by the project, since a sprint runs on one
    machine; its pin and recent use are its sidebar group's, as in the draft's menu. */
function sprintProjectRow(project: SidebarProjectGroupMember, group: SidebarProjectSnapshot) {
  return {
    group: {
      projectKey: projectKeyOf(project),
      displayName: project.title,
      pinned: group.pinned,
      memberProjects: group.memberProjects,
    },
    targetProject: project,
  };
}

/** Projects a sprint can start in (unarchived, not the No-project workspace, on a machine with a
    No-project workspace to keep the sprint's notes in) and their menu rows. */
export function useSprintProjectChoices(): {
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly rows: DraftProjectMenuChoices;
} {
  const allProjects = useProjects();
  const { scratchWorkspaceRootFor } = useScratchProject();
  const groups = useSidebarProjectGroups();
  const threads = useQuietThreadShells();
  const { canPinProjectGroup, toggleProjectGroupPin } = useProjectPin();
  const projects = allProjects.filter((project) => {
    const scratchRoot = scratchWorkspaceRootFor(project.environmentId);
    return (
      project.archivedAt == null && scratchRoot !== null && project.workspaceRoot !== scratchRoot
    );
  });
  const keys = new Set(projects.map(projectKeyOf));
  return {
    projects,
    rows: {
      entries: groups.flatMap((group) =>
        group.memberProjects
          .filter((member) => keys.has(projectKeyOf(member)))
          .map((member) => sprintProjectRow(member, group)),
      ),
      recentKeys: rankRecentProjectEntries(
        groups.map((group) => ({ group })),
        threads,
        groups.length,
      ).flatMap(({ group }) => group.memberProjects.map(projectKeyOf)),
      canPin: canPinProjectGroup,
      togglePin: toggleProjectGroupPin,
      noProjectEnvironmentId: null,
    },
  };
}
