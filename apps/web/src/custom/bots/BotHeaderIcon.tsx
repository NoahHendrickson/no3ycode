/**
 * The icon a sprint or a coordinator leads its title with in the stage header — see
 * `.fork/customizations.yaml#fork-sprints` and `#fork-coordinator-threads`.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";

import { useQuietThreadShell } from "~/state/entities";

import { CoordinatorIcon } from "../icons/lucide-hugeicons";
import { SprintTilePicker } from "../sprints/SprintTilePicker";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";

/** A sprint's tile (fork-sprint-tiles), SPRINT_TILE_HEIGHT tall, which opens its colour and size picker; a coordinator's section icon, at the sidebar
    labels' size and gap (SidebarV2SectionLabel). Other threads get nothing. */
export function BotHeaderIcon(props: { readonly threadRef: ScopedThreadRef }) {
  const shell = useQuietThreadShell(props.threadRef);
  if (shell === null) return null;
  if (isSprintThread(shell.source)) return <SprintTilePicker sprint={shell} />;
  if (isForkCoordinatorThread(shell.source)) {
    return <CoordinatorIcon className="mr-1.5 size-4 shrink-0" />;
  }
  return null;
}
