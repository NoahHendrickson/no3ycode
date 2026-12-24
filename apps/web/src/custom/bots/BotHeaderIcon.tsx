/**
 * The icon a sprint leads its title with in the stage header — see
 * `.fork/customizations.yaml#fork-sprints`.
 */
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { useQuietThreadShell } from "~/state/entities";

import { SprintHeaderTile } from "../sprints/SprintTilePicker";

export function BotHeaderIcon(props: { readonly threadRef: ScopedThreadRef }) {
  const shell = useQuietThreadShell(props.threadRef);
  if (shell === null) return null;
  if (isSprintThread(shell.source)) return <SprintHeaderTile sprint={shell} />;
  return null;
}
