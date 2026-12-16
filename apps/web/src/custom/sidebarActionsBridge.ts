import type { ContextMenuSource, ScopedThreadRef } from "@t3tools/contracts";

import type { SnoozePreset } from "~/components/Sidebar.snooze";
import { useThreadSelectionStore } from "~/threadSelectionStore";

export interface ProjectChildActions {
  readonly pinned: boolean;
  readonly setPinned: (pinned: boolean) => void;
  readonly rename: (save: (title: string) => void) => void;
}

/** Sidebar actions reached from outside it (fork-collapsed-thread-tabs), so both run the
    sidebar's own code. The collapsed sidebar stays mounted offcanvas, so they stay live. */
type OpenThreadMenu = (
  threadRef: ScopedThreadRef,
  position: { x: number; y: number },
  source?: ContextMenuSource,
  child?: ProjectChildActions,
) => void;
type StartThreadInProject = (projectKey: string) => void;

let registeredOpenThreadMenu: OpenThreadMenu | null = null;
let registeredStartThreadInProject: StartThreadInProject | null = null;

export function registerSidebarThreadMenu(handler: OpenThreadMenu): () => void {
  registeredOpenThreadMenu = handler;
  return () => {
    if (registeredOpenThreadMenu === handler) registeredOpenThreadMenu = null;
  };
}

/** The menu for this one thread, never for a selection made in the sidebar. */
export function openSidebarThreadMenu(
  threadRef: ScopedThreadRef,
  position: { x: number; y: number },
  child?: ProjectChildActions,
  source?: ContextMenuSource,
): void {
  const selection = useThreadSelectionStore.getState();
  if (selection.hasSelection()) selection.clearSelection();
  registeredOpenThreadMenu?.(threadRef, position, source, child);
}

export function registerSidebarStartThreadInProject(handler: StartThreadInProject): () => void {
  registeredStartThreadInProject = handler;
  return () => {
    if (registeredStartThreadInProject === handler) registeredStartThreadInProject = null;
  };
}

/** False when no sidebar is mounted to start it. */
export function startSidebarThreadInProject(projectKey: string): boolean {
  if (!registeredStartThreadInProject) return false;
  registeredStartThreadInProject(projectKey);
  return true;
}

/** The sidebar's own row actions, each with its toasts, for thread rows drawn outside it (a
    sprint's or coordinator's thread cards; fork-sprints). Settle and snooze stay on the thread. */
export interface SidebarThreadActions {
  readonly openSprintChild: (threadRef: ScopedThreadRef) => void;
  readonly pin: (threadRef: ScopedThreadRef) => void;
  readonly unpin: (threadRef: ScopedThreadRef) => void;
  readonly snooze: (threadRef: ScopedThreadRef, preset: Pick<SnoozePreset, "snoozedUntil">) => void;
  readonly wake: (threadRef: ScopedThreadRef) => void;
  readonly settle: (threadRef: ScopedThreadRef) => void;
  readonly unsettle: (threadRef: ScopedThreadRef) => void;
}

let registeredThreadActions: SidebarThreadActions | null = null;

export function registerSidebarThreadActions(actions: SidebarThreadActions): () => void {
  registeredThreadActions = actions;
  return () => {
    if (registeredThreadActions === actions) registeredThreadActions = null;
  };
}

/** Null when no sidebar is mounted to run them. */
export function sidebarThreadActions(): SidebarThreadActions | null {
  return registeredThreadActions;
}
