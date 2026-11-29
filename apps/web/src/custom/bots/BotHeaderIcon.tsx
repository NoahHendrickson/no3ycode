/**
 * The icon a sprint or a coordinator leads its title with in the stage header — see
 * `.fork/customizations.yaml#fork-sprints` and `#fork-coordinator-threads`.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";

import { useQuietThreadShell } from "~/state/entities";

import { Package04Icon, WorkflowSquare10Icon } from "../icons/lucide-hugeicons";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";

/** Its sidebar section's icon, at the sidebar labels' size and gap (SidebarV2SectionLabel). Other
    threads get nothing. */
export function BotHeaderIcon(props: { readonly threadRef: ScopedThreadRef }) {
  const shell = useQuietThreadShell(props.threadRef);
  if (shell === null) return null;
  if (isSprintThread(shell.source)) return <Package04Icon className="mr-1.5 size-4 shrink-0" />;
  if (isForkCoordinatorThread(shell.source)) {
    return <WorkflowSquare10Icon className="mr-1.5 size-4 shrink-0" />;
  }
  return null;
}
