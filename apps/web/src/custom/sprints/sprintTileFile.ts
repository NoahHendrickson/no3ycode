/** Reading a sprint's tile — see `.fork/customizations.yaml#fork-sprint-tiles`. */
import { SPRINT_TILE_FILE, SPRINT_TILE_NO_FILE } from "@t3tools/client-runtime/fork-sprint-tile";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";

import { projectEnvironment } from "~/state/projects";

/** The read of a sprint's `icon.json`, which every change to the tile refreshes. */
export function sprintTileFileAtom(
  sprint: Pick<EnvironmentThreadShell, "environmentId" | "worktreePath">,
) {
  return sprint.worktreePath === null
    ? SPRINT_TILE_NO_FILE
    : projectEnvironment.readFile({
        environmentId: sprint.environmentId,
        input: { cwd: sprint.worktreePath, relativePath: SPRINT_TILE_FILE, allowMissing: true },
      });
}
