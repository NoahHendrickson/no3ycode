/**
 * Home's Projects as a grid of tiles — see `.fork/customizations.yaml#no3y-projects-grid`. The
 * sprint host rows fold into rows of four tiles; coordinators stay rows.
 */
import { useAtomValue } from "@effect/atom-react";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";
import { AsyncResult } from "effect/reactivity";

import { mobilePreferencesAtom, saveMobilePreferences } from "../src/state/preferences";
import { useAtomCommand } from "../src/state/use-atom-command";
import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";
import {
  no3yStatusGroupedItemsAreEqual,
  type No3yHostListItem,
  type No3yStatusGroupedListItem,
} from "./mobileStatusGrouping";

export const NO3Y_PROJECTS_GRID_COLUMNS = 4;

export interface No3yProjectsGridRowItem {
  readonly type: "no3y-projects-grid-row";
  readonly key: string;
  readonly hosts: ReadonlyArray<No3yHostListItem>;
}

export type No3yHomeListItem = No3yStatusGroupedListItem | No3yProjectsGridRowItem;

/** `items` with each run of project rows folded into rows of four tiles. */
export function no3yProjectsGridItems(
  items: ReadonlyArray<No3yStatusGroupedListItem>,
): ReadonlyArray<No3yHomeListItem> {
  const result: No3yHomeListItem[] = [];
  let run: No3yHostListItem[] = [];
  const flush = () => {
    for (let start = 0; start < run.length; start += NO3Y_PROJECTS_GRID_COLUMNS) {
      const hosts = run.slice(start, start + NO3Y_PROJECTS_GRID_COLUMNS);
      result.push({ type: "no3y-projects-grid-row", key: `no3y-projects-grid:${start}`, hosts });
    }
    run = [];
  };
  for (const item of items) {
    if (item.type === "no3y-host" && isSprintThread(item.thread.source)) {
      run.push(item);
      continue;
    }
    flush();
    result.push(item);
  }
  flush();
  return result;
}

export function no3yHomeListItemsAreEqual(
  previous: No3yHomeListItem,
  next: No3yHomeListItem,
): boolean {
  if (previous.type === "no3y-projects-grid-row" || next.type === "no3y-projects-grid-row") {
    return (
      previous.type === "no3y-projects-grid-row" &&
      next.type === "no3y-projects-grid-row" &&
      previous.key === next.key &&
      previous.hosts.length === next.hosts.length &&
      previous.hosts.every((host, index) => {
        const nextHost = next.hosts[index];
        return nextHost !== undefined && no3yStatusGroupedItemsAreEqual(host, nextHost);
      })
    );
  }
  return no3yStatusGroupedItemsAreEqual(previous, next);
}

/** What a tile wears at its top-right corner, or null when idle. */
export type No3yProjectsGridIndicator =
  | { readonly kind: "pill"; readonly text: string; readonly tone: "approval" | "failed" }
  | { readonly kind: "mark"; readonly mark: SidebarV2CardStatusKind }
  | null;

/** The row's own mark while it needs you, fails or works; otherwise, as the Mac lifts an idle
    project by its children's work: "!" when the first child needing you failed, else a count of
    those children, else the working mark while a child works. */
export function no3yProjectsGridIndicator(host: No3yHostListItem): No3yProjectsGridIndicator {
  const needYou = host.counts.input;
  switch (host.statusKind) {
    case "failed":
      return { kind: "pill", text: "!", tone: "failed" };
    case "approval":
    case "input":
    case "request":
    case "limited":
      return countPill(Math.max(1, needYou));
    case "working":
      return { kind: "mark", mark: "working" };
    case "waiting":
    case "done":
    case "woke":
    case "monitoring":
    case "connection":
    case null:
      break;
  }
  if (needYou > 0) {
    return host.tree.branches[0]?.statusKind === "failed"
      ? { kind: "pill", text: "!", tone: "failed" }
      : countPill(needYou);
  }
  if (host.counts.working > 0 && host.statusKind !== "done" && host.statusKind !== "woke") {
    return { kind: "mark", mark: "working" };
  }
  return host.statusKind === null || host.statusKind === "connection"
    ? null
    : { kind: "mark", mark: host.statusKind };
}

function countPill(count: number): No3yProjectsGridIndicator {
  return { kind: "pill", text: count > 9 ? "9+" : String(count), tone: "approval" };
}

/** Whether Home shows its Projects as tiles; per device, in mobile preferences. */
export function useNo3yProjectsGrid() {
  const preferencesResult = useAtomValue(mobilePreferencesAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const loaded = AsyncResult.isSuccess(preferencesResult);
  const on = loaded && preferencesResult.value.no3yProjectsGrid === true;
  const toggle = () => {
    if (!loaded) return;
    void savePreferences({
      transform: (current) => ({ no3yProjectsGrid: current.no3yProjectsGrid !== true }),
    });
  };
  return { on, toggle };
}
