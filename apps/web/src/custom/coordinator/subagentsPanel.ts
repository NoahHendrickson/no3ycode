import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { createContext } from "react";
import type { useGT } from "gt-react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isForkCoordinatorThread } from "@t3tools/shared/forkBotTags";

import { useRightPanelStore } from "~/rightPanelStore";
import { readThreadShell } from "~/state/entities";
import { threadPopoutWindow } from "~/threadPopoutStore";
import { showBotThreadsPanel } from "../bots/botThreadsPanelStore";

/** Null when Subagents uses the ordinary right-panel tab. */
export const CoordinatorPanelVisible = createContext<boolean | null>(null);

export function closeSubagentsLabel(gt: ReturnType<typeof useGT>) {
  return gt`Close ${{ title: gt`Subagents` }}`;
}

export function openSubagentsPanel(ref: ScopedThreadRef, options?: { replaceRightPanel: boolean }) {
  const shell = readThreadShell(ref);
  if (!shell || !isForkCoordinatorThread(shell.source)) {
    useRightPanelStore.getState().open(ref, "subagents");
    return;
  }
  const trigger = (threadPopoutWindow(ref) ?? window).document.querySelector(
    `[data-fork-coordinator-key="${CSS.escape(scopedThreadKey(ref))}"]`,
  );
  // Navigation can finish before the stage mounts. Keep the requested list visible until it can be measured.
  if (!trigger || options?.replaceRightPanel) {
    const panels = useRightPanelStore.getState();
    panels.setMaximized(ref, false);
    panels.close(ref);
  }
  showBotThreadsPanel({ botRef: ref, threadRef: ref, trigger });
}
