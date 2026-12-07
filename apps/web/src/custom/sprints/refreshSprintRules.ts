/**
 * Bringing an existing sprint's rules up to date — see
 * `.fork/customizations.yaml#fork-sprint-rules-refresh`. Only what sprintRulesRefresh replaces is
 * rewritten; what the owner and the sprint keep is only ever added.
 */
import type { FolderFiles } from "../hostFolderFiles";
import { refreshFolderRules, RULES_FILE, rulesVersion } from "../refreshFolderRules";
import { listedSprintProjects, SPRINT_PROJECTS_FILE } from "./sprintProjectsFile";
import {
  SPRINT_NEW_NAME_FILE,
  SPRINT_PROJECTS_SEEN_FILE,
  SPRINT_RULES_VERSION,
  type SprintIdentity,
  sprintRulesRefresh,
} from "./sprintSeedFiles";

/** The sprint's name, CLAUDE.md's heading, under the version marker when it has one. */
const NAME_HEADING = /^(<!--[^\n]*-->\n)?# (.*)/;

/** Resolves to whether it wrote anything. A sprint renamed since its CLAUDE.md was written, wherever
    it was renamed, gets the new name in its heading, and its turn hook says so once. That note goes
    first: a failure after it leaves the old heading, so a later attempt starts over. */
export async function refreshSprintRules(
  files: FolderFiles,
  sprint: SprintIdentity,
): Promise<boolean> {
  const current = await files.read(RULES_FILE);
  if (current === null || rulesVersion(current) > SPRINT_RULES_VERSION) return false;
  const heading = NAME_HEADING.exec(current);
  const renamed = heading !== null && heading[2]?.trim() !== sprint.name;
  if (renamed) await files.write(SPRINT_NEW_NAME_FILE, `${sprint.name}\n`);
  const refreshed = await refreshFolderRules(files, {
    version: SPRINT_RULES_VERSION,
    // Rules version 5 and older listed the other projects in CLAUDE.md itself: the list moves into
    // the PROJECTS.md the refresh adds. Later rules list none, so this finds none.
    refresh: (old) => sprintRulesRefresh(sprint, listedSprintProjects(old)),
  });
  // Hooks from before version 19 kept no copy, and the next change is shown against one.
  if (refreshed && (await files.read(SPRINT_PROJECTS_SEEN_FILE)) === null) {
    await files.write(SPRINT_PROJECTS_SEEN_FILE, (await files.read(SPRINT_PROJECTS_FILE)) ?? "");
  }
  if (!refreshed && renamed) {
    await files.write(
      RULES_FILE,
      current.replace(NAME_HEADING, (_, marker = "") => `${marker}# ${sprint.name}`),
    );
  }
  return refreshed || renamed;
}
