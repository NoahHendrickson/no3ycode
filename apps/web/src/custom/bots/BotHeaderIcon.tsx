/**
 * The icon a sprint or a coordinator leads its title with in the stage header — see
 * `.fork/customizations.yaml#fork-sprints` and `#fork-coordinator-threads`.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";

import { useQuietThreadShell } from "~/state/entities";

import { CoordinatorTile } from "../coordinator/CoordinatorTile";
import { SPRINT_HEADER_TILE_HEIGHT } from "../sprints/SprintTile";
import { SprintTilePicker } from "../sprints/SprintTilePicker";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";

/** A sprint's tile opens its picker. A coordinator shows its repository tile. */
export function BotHeaderIcon(props: { readonly threadRef: ScopedThreadRef }) {
  const shell = useQuietThreadShell(props.threadRef);
  if (shell === null) return null;
  if (isSprintThread(shell.source)) return <SprintTilePicker sprint={shell} />;
  if (isForkCoordinatorThread(shell.source)) {
    return <CoordinatorTile thread={shell} size={SPRINT_HEADER_TILE_HEIGHT} className="mr-1.5" />;
  }
  return null;
}
