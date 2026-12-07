/**
 * Bringing an existing sprint's rules and name up to date — see
 * `.fork/customizations.yaml#fork-sprint-rules-refresh`. CLAUDE.md is written when the folder is
 * made and the sprint cannot edit it, so rules added later, and a new name, reach it only here. What
 * the owner and the sprint keep is only ever added.
 */
import type { FolderFiles } from "../hostFolderFiles";
import { listedSprintProjects, SPRINT_PROJECTS_FILE } from "./sprintProjectsFile";
import {
  SPRINT_NAME_SEEN_FILE,
  SPRINT_PROJECTS_SEEN_FILE,
  SPRINT_RULES_VERSION,
  type SprintIdentity,
  sprintRulesRefresh,
} from "./sprintSeedFiles";

const RULES_FILE = "CLAUDE.md";
/** The sprint's name, CLAUDE.md's heading, under the version marker when it has one. */
const NAME_HEADING = /^(<!--[^\n]*-->\n)?# (.*)/;

/** The version a CLAUDE.md declares on its first line; one without a marker is the oldest. */
function rulesVersion(contents: string): number {
  const marker = /^<!-- sprint-rules: (\d+) -->/.exec(contents);
  return marker?.[1] === undefined ? 1 : Number(marker[1]);
}

/** Where the replaced CLAUDE.md is kept, one copy per version, in case its owner edited it. */
export function previousRulesFile(version: number): string {
  return `.claude/CLAUDE.v${version}.md`;
}

/** Replaces rules older than SPRINT_RULES_VERSION; current ones only get the sprint's name, which
    the turn hook compares with the one it last saw. Newer rules, or no CLAUDE.md (a sprint still
    being seeded), are left alone. CLAUDE.md goes last: its marker says the refresh finished, so
    after a failure a later attempt starts over. */
export async function refreshSprintRules(
  files: FolderFiles,
  sprint: SprintIdentity,
): Promise<void> {
  const current = await files.read(RULES_FILE);
  if (current === null) return;
  const version = rulesVersion(current);
  if (version > SPRINT_RULES_VERSION) return;
  // The heading is one line; a title set by an agent may not be.
  const name = sprint.name.replace(/\s+/g, " ").trim();
  if (version === SPRINT_RULES_VERSION) {
    const named = current.replace(NAME_HEADING, (_, marker = "") => `${marker}# ${name}`);
    if (named !== current) await files.write(RULES_FILE, named);
    return;
  }

  const addMissing = async (relativePath: string, contents: string) => {
    if ((await files.read(relativePath)) === null) await files.write(relativePath, contents);
  };
  // Rules version 5 and older listed the other projects in CLAUDE.md itself: the list moves into
  // the PROJECTS.md added here. Later rules list none, so this finds none.
  const { rules, replace, addIfMissing } = sprintRulesRefresh(
    { ...sprint, name },
    listedSprintProjects(current),
  );
  await files.write(previousRulesFile(version), current);
  for (const file of addIfMissing) await addMissing(file.relativePath, file.contents);
  // Hooks from before version 19 kept neither copy, and the next change is told against them.
  await addMissing(SPRINT_NAME_SEEN_FILE, `${NAME_HEADING.exec(current)?.[2]?.trim() ?? name}\n`);
  await addMissing(SPRINT_PROJECTS_SEEN_FILE, (await files.read(SPRINT_PROJECTS_FILE)) ?? "");
  for (const file of replace) await files.write(file.relativePath, file.contents);
  await files.write(RULES_FILE, rules);
}
