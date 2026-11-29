/**
 * What a sprint or a coordinator shows in place of upstream's empty conversation and ahead of its
 * title in the stage header — see `.fork/customizations.yaml#fork-sprints` and
 * `#fork-coordinator-threads`.
 */
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";
import type { ReactNode } from "react";

import { useQuietThreadShell } from "~/state/entities";

import { Package04Icon, WorkflowSquare10Icon } from "../icons/lucide-hugeicons";
import { SprintEmptyConversation } from "../sprints/SprintEmptyConversation";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";

/** A sprint's empty conversation: its starter prompts. Other threads keep `fallback`. */
export function BotEmptyConversation(props: {
  readonly threadKey: string;
  readonly fallback: ReactNode;
}) {
  const threadRef = parseScopedThreadKey(props.threadKey);
  const shell = useQuietThreadShell(threadRef);
  if (shell !== null && threadRef !== null && isSprintThread(shell.source)) {
    return <SprintEmptyConversation sprintRef={threadRef} />;
  }
  return props.fallback;
}

/** The icon a sprint's or a coordinator's sidebar section leads with, before its title in the
    stage header. Other threads get nothing. */
export function BotHeaderMascot(props: { readonly threadRef: ScopedThreadRef }) {
  const shell = useQuietThreadShell(props.threadRef);
  if (shell === null) return null;
  // The sidebar labels' icon size and gap (SidebarV2SectionLabel).
  if (isSprintThread(shell.source)) return <Package04Icon className="mr-1.5 size-4 shrink-0" />;
  if (isForkCoordinatorThread(shell.source)) {
    return <WorkflowSquare10Icon className="mr-1.5 size-4 shrink-0" />;
  }
  return null;
}
