/**
 * The icon a sprint or a coordinator leads its title with in the stage header — see
 * `.fork/customizations.yaml#fork-sprints` and `#fork-coordinator-threads`.
 */
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";

import { useQuietThreadShell } from "~/state/entities";

import { CoordinatorHeaderTile } from "../coordinator/CoordinatorTile";
import { SprintHeaderTile } from "../sprints/SprintTilePicker";

export function BotHeaderIcon(props: { readonly threadRef: ScopedThreadRef }) {
  const shell = useQuietThreadShell(props.threadRef);
  if (shell === null) return null;
  if (isSprintThread(shell.source)) return <SprintHeaderTile sprint={shell} />;
  if (isForkCoordinatorThread(shell.source)) return <CoordinatorHeaderTile thread={shell} />;
  return null;
}
