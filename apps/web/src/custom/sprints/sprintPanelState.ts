/**
 * The tabs of a sprint's Threads panel — see `.fork/customizations.yaml#fork-sprints`. The open
 * tab is kept per sprint for the session, so leaving and coming back keeps it.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";

import { readThreadShell } from "~/state/entities";

import { openBotThreadsChild } from "../bots/botThreadsPanelStore";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";

export const SPRINT_PANEL_TABS = [
  { id: "threads", label: "Threads" },
  { id: "pullRequests", label: "Pull requests" },
  // The goal, instructions, memory and library in one place (owner, 2026-12-05).
  { id: "context", label: "Context" },
] as const;

/** Room for the tabs and, on Threads, search, filter and sort beside the close button. */
export const SPRINT_PANEL_DEFAULT_WIDTH = 380;

export type SprintPanelTab = (typeof SPRINT_PANEL_TABS)[number]["id"];

export function isSprintPanelTab(value: unknown): value is SprintPanelTab {
  return SPRINT_PANEL_TABS.some((tab) => tab.id === value);
}

const useSprintPanelTabStore = create<{
  readonly bySprintKey: Readonly<Record<string, SprintPanelTab>>;
}>(() => ({ bySprintKey: {} }));

export function setSprintPanelTab(sprintKey: string, tab: SprintPanelTab): void {
  useSprintPanelTabStore.setState((state) => ({
    bySprintKey: { ...state.bySprintKey, [sprintKey]: tab },
  }));
}

export function useSprintPanelTab(sprintKey: string): SprintPanelTab {
  return useSprintPanelTabStore((state) => state.bySprintKey[sprintKey]) ?? "threads";
}

/** Opens `target` in the panel of `hostRef` when that conversation is a sprint, so the sprint
    stays on screen; false when it is not one, and the caller opens the thread its own way. */
export function openInSprintPanel(
  hostRef: ScopedThreadRef | null | undefined,
  target: ScopedThreadRef,
): boolean {
  if (hostRef == null || scopedThreadKey(hostRef) === scopedThreadKey(target)) return false;
  const host = readThreadShell(hostRef);
  if (host === null || !isSprintThread(host.source)) return false;
  if (!openBotThreadsChild(hostRef, target)) return false;
  setSprintPanelTab(scopedThreadKey(hostRef), "threads");
  return true;
}
