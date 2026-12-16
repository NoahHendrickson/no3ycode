import { CSS } from "@dnd-kit/utilities";
import { arrayMove, useSortable } from "@dnd-kit/sortable";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  resolveThreadActivityTimestamp,
  toSortableTimestamp,
} from "@t3tools/client-runtime/state/thread-sort";
import * as Schema from "effect/Schema";

import { orderItemsByPreferredIds } from "~/components/Sidebar.logic";

export const SprintSort = Schema.Literals(["manual", "recent", "alphabetical"]);
export const sprintKey = (sprint: EnvironmentThreadShell) =>
  scopedThreadKey(scopeThreadRef(sprint.environmentId, sprint.id));

const activity = (thread: EnvironmentThreadShell) =>
  toSortableTimestamp(resolveThreadActivityTimestamp(thread) ?? thread.createdAt) ?? 0;

export function orderSidebarSprints(
  sprints: readonly EnvironmentThreadShell[],
  threads: readonly EnvironmentThreadShell[],
  sort: typeof SprintSort.Type,
  manual: readonly string[],
) {
  if (sprints.length < 2) return sprints;
  if (sort === "manual") {
    if (manual.length === 0) return sprints;
    return orderItemsByPreferredIds({ items: sprints, preferredIds: manual, getId: sprintKey });
  }
  if (sort === "alphabetical") {
    const names = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
    return sprints.toSorted((a, b) => names.compare(a.title, b.title));
  }
  const projects = sprints.map((sprint) => ({ sprint, latest: activity(sprint) }));
  const byKey = new Map(projects.map((project) => [sprintKey(project.sprint), project]));
  for (const thread of threads) {
    if (thread.archivedAt !== null) continue;
    const parent = threadParentOf(thread);
    if (!parent) continue;
    const project = byKey.get(scopedThreadKey(parent));
    if (project) project.latest = Math.max(project.latest, activity(thread));
  }
  return projects.sort((a, b) => b.latest - a.latest).map((project) => project.sprint);
}

export function moveSidebarSprint(
  order: ReadonlySet<string>,
  visible: readonly string[],
  activeId: string,
  overId: string,
) {
  const from = visible.indexOf(activeId);
  const to = visible.indexOf(overId);
  if (from < 0 || to < 0 || from === to) return null;
  const slots = new Set(visible);
  const moved = arrayMove([...visible], from, to);
  let index = 0;
  return Array.from(order, (key) => (slots.has(key) ? moved[index++]! : key));
}

export function useSprintSortable(id: string) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return {
    listeners,
    itemProps: {
      ref: setNodeRef,
      style: { transform: CSS.Translate.toString(transform), transition },
    },
    dragClass: isDragging && "z-20 opacity-80",
  };
}
