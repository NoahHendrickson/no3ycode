/**
 * The tabs of a sprint's Threads panel — see `.fork/customizations.yaml#fork-sprints`. The open
 * tab is kept per sprint for the session, so leaving and coming back keeps it.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { HistoryState } from "@tanstack/react-router";
import { create } from "zustand";

import { readThreadShell } from "~/state/entities";

import { openBotThreadsChild } from "../bots/botThreadsPanelStore";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";
import type { SprintPullRequestFilter } from "@t3tools/client-runtime/fork-sprint-pull-request-list";

export type SprintChildView = "full" | "split";

declare module "@tanstack/react-router" {
  interface HistoryState {
    forkSprintChild?: string;
    forkSprintView?: SprintChildView;
  }
}

export function sprintChildRouteState(ref: ScopedThreadRef, view: SprintChildView) {
  return { forkSprintChild: scopedThreadKey(ref), forkSprintView: view };
}

export function sprintChildView(state: HistoryState, childKey: string) {
  return state.forkSprintChild === childKey ? (state.forkSprintView ?? "split") : null;
}

export const SPRINT_PANEL_TABS = [
  { id: "threads", label: "Threads" },
  { id: "pullRequests", label: "Pull requests" },
  // The goal, instructions, memory and library in one place (owner, 2026-12-05).
  { id: "context", label: "Context" },
  // The name and the folders (owner, 2026-12-07).
  // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
  { id: "settings", label: "Settings" },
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

/** What a sprint's Pull requests tab is searched and narrowed to, and its folded sections. For the
    session only, so a filter never hides PRs after a restart. */
export interface SprintPullRequestsView extends SprintPullRequestFilter {
  readonly folded: ReadonlyArray<string>;
}

/** Clearing writes this, so the folded sections stay folded. */
export const EMPTY_SPRINT_PULL_REQUEST_FILTER: SprintPullRequestFilter = {
  query: "",
  statuses: [],
  areas: [],
};

const EMPTY_SPRINT_PULL_REQUESTS_VIEW: SprintPullRequestsView = {
  ...EMPTY_SPRINT_PULL_REQUEST_FILTER,
  folded: [],
};

const useSprintPullRequestsViewStore = create<{
  readonly bySprintKey: Readonly<Record<string, SprintPullRequestsView>>;
}>(() => ({ bySprintKey: {} }));

export function useSprintPullRequestsView(sprintKey: string): SprintPullRequestsView {
  return (
    useSprintPullRequestsViewStore((state) => state.bySprintKey[sprintKey]) ??
    EMPTY_SPRINT_PULL_REQUESTS_VIEW
  );
}

export function updateSprintPullRequestsView(
  sprintKey: string,
  patch: Partial<SprintPullRequestsView>,
): void {
  useSprintPullRequestsViewStore.setState((state) => ({
    bySprintKey: {
      ...state.bySprintKey,
      [sprintKey]: {
        ...(state.bySprintKey[sprintKey] ?? EMPTY_SPRINT_PULL_REQUESTS_VIEW),
        ...patch,
      },
    },
  }));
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
