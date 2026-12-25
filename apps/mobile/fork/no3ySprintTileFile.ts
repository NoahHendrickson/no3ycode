/** Reading a sprint's tile on iOS — see `.fork/customizations.yaml#fork-sprint-tiles`. */
import {
  SPRINT_TILE_NO_FILE,
  sprintTileFileRequest,
} from "@t3tools/client-runtime/fork-sprint-tile";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";

import { projectEnvironment } from "../src/state/projects";

export function no3ySprintTileFileAtom(
  sprint: Pick<EnvironmentThreadShell, "environmentId" | "worktreePath">,
) {
  return sprint.worktreePath === null
    ? SPRINT_TILE_NO_FILE
    : projectEnvironment.readFile(sprintTileFileRequest(sprint.environmentId, sprint.worktreePath));
}
