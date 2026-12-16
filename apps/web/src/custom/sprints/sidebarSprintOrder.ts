import { arrayMove } from "@dnd-kit/sortable";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import * as Schema from "effect/Schema";

import { orderItemsByPreferredIds } from "~/components/Sidebar.logic";

export const SprintSort = Schema.Literals(["manual", "recent", "alphabetical"]);
export const sprintKey = (sprint: EnvironmentThreadShell) =>
  scopedThreadKey(scopeThreadRef(sprint.environmentId, sprint.id));

const activity = (thread: EnvironmentThreadShell) =>
  Date.parse(resolveThreadActivityTimestamp(thread) ?? thread.createdAt);

export function orderSidebarSprints(
  sprints: readonly EnvironmentThreadShell[],
  threads: readonly EnvironmentThreadShell[],
  sort: typeof SprintSort.Type,
  manual: readonly string[],
) {
  if (sprints.length < 2) return sprints;
  if (sort === "manual") {
    return orderItemsByPreferredIds({ items: sprints, preferredIds: manual, getId: sprintKey });
  }
  if (sort === "alphabetical") {
    const names = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
    return sprints.toSorted((a, b) => names.compare(a.title, b.title));
  }
  const latest = new Map(sprints.map((sprint) => [sprintKey(sprint), activity(sprint)]));
  for (const thread of threads) {
    if (thread.archivedAt !== null) continue;
    const parent = threadParentOf(thread);
    if (!parent) continue;
    const key = scopedThreadKey(parent);
    const previous = latest.get(key);
    if (previous !== undefined) latest.set(key, Math.max(previous, activity(thread)));
  }
  return sprints.toSorted((a, b) => latest.get(sprintKey(b))! - latest.get(sprintKey(a))!);
}

export function moveSidebarSprint(
  saved: readonly string[],
  all: readonly string[],
  visible: string[],
  from: number,
  to: number,
) {
  // Keep hidden projects and disconnected machines in their slots across drags.
  const order = new Set([...saved, ...all]);
  const slots = new Set(visible);
  const moved = arrayMove(visible, from, to);
  let index = 0;
  return Array.from(order, (key) => (slots.has(key) ? moved[index++]! : key));
}
