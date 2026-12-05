/**
 * Bringing an existing sprint's rules up to date — see
 * `.fork/customizations.yaml#fork-sprint-rules-refresh`. Only what sprintRulesRefresh replaces is
 * rewritten; what the owner and the sprint keep is only ever added.
 */
import type { FolderFiles } from "../hostFolderFiles";
import { refreshFolderRules } from "../refreshFolderRules";
import {
  listedSprintProjects,
  SPRINT_RULES_VERSION,
  type SprintIdentity,
  sprintRulesRefresh,
} from "./sprintSeedFiles";

export function refreshSprintRules(files: FolderFiles, sprint: SprintIdentity): Promise<boolean> {
  return refreshFolderRules(files, {
    version: SPRINT_RULES_VERSION,
    // Rules version 5 and older listed the other projects in CLAUDE.md itself: the list moves into
    // the PROJECTS.md the refresh adds. Later rules list none, so this finds none.
    refresh: (current) => sprintRulesRefresh(sprint, listedSprintProjects(current)),
  });
}
