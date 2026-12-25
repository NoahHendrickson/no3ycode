/**
 * Sidebar V2's optional project grouping — see
 * `.fork/customizations.yaml#sidebar-v2-project-grouping`.
 *
 * Upstream's V2 list is deliberately flat: one stream in activity order, with
 * the project scope menu answering "only this project". Grouping is the other
 * question — "everything, but sorted by which repo it belongs to" — and it is a
 * preference rather than a replacement, so it only re-buckets the active cards.
 * The snoozed and settled shelves stay flat: they are already time-ordered
 * tails, and slicing a tail by project turns two headers into two dozen.
 *
 * Both modes come out of `buildActiveThreadSections` (client-runtime, shared with iOS) as the same shape — a list
 * of sections, flat being the one-section case. The caller then has a single
 * sequence to render from and to flatten for keyboard order, rather than a mode
 * flag re-tested at each of those sites, where the two could silently disagree
 * about what order the list is in.
 *
 * Group headers collapse: a collapsed section hides its cards (except the open
 * route thread, matching the snoozed shelf), and collapsed keys persist in
 * localStorage so a reload does not re-expand every group.
 *
 * The preferences are device-local (localStorage, not client settings). They
 * are fork-only affordances and a contracts field would put a fork-shaped key
 * in a schema upstream owns, which every sync would then have to carry.
 */
import type { CollisionDetection } from "@dnd-kit/core";
import * as Schema from "effect/Schema";
import { useCallback, useMemo } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";

const SIDEBAR_V2_GROUP_BY_PROJECT_STORAGE_KEY = "t3code:fork:sidebar-v2-group-by-project:v1";
const SIDEBAR_V2_GROUP_BY_STATUS_STORAGE_KEY = "t3code:fork:sidebar-v2-group-by-status:v1";
const SIDEBAR_V2_COLLAPSED_PROJECTS_STORAGE_KEY = "t3code:fork:sidebar-v2-collapsed-projects:v1";

const CollapsedKeys = Schema.Array(Schema.String);
const EMPTY_COLLAPSED_KEYS: readonly string[] = [];

/** How the active cards are sectioned: one flat run, one section per project,
    one per status (`sidebar-v2-status-grouping`), or per project with status
    sections inside each (`sidebar-v2-project-status-grouping`). Stored as the
    two booleans the original switches shipped with; both on is project-status. */
export type SidebarV2Grouping = "none" | "project" | "status" | "project-status";

export function useSidebarV2Grouping(): readonly [
  SidebarV2Grouping,
  (grouping: SidebarV2Grouping) => void,
] {
  const [byProject, setByProject] = useLocalStorage(
    SIDEBAR_V2_GROUP_BY_PROJECT_STORAGE_KEY,
    false,
    Schema.Boolean,
  );
  const [byStatus, setByStatus] = useLocalStorage(
    SIDEBAR_V2_GROUP_BY_STATUS_STORAGE_KEY,
    false,
    Schema.Boolean,
  );
  const grouping: SidebarV2Grouping = byProject
    ? byStatus
      ? "project-status"
      : "project"
    : byStatus
      ? "status"
      : "none";
  const setGrouping = useCallback(
    (next: SidebarV2Grouping) => {
      setByProject(next === "project" || next === "project-status");
      setByStatus(next === "status" || next === "project-status");
    },
    [setByProject, setByStatus],
  );
  return [grouping, setGrouping];
}

/** A persisted set of collapsed section keys, as a Set for O(1) membership in
    the list memos. `isKey` narrows what was stored to the caller's key type,
    dropping anything stale. */
export function useSidebarV2CollapsedKeys<K extends string>(
  storageKey: string,
  isKey: (key: string) => key is K,
): readonly [ReadonlySet<K>, (key: K) => void] {
  const [keys, setKeys] = useLocalStorage(storageKey, EMPTY_COLLAPSED_KEYS, CollapsedKeys);
  const collapsed = useMemo(() => new Set(keys.filter(isKey)), [isKey, keys]);
  const toggle = useCallback(
    (key: K) => {
      setKeys((previous) =>
        previous.includes(key) ? previous.filter((entry) => entry !== key) : [...previous, key],
      );
    },
    [setKeys],
  );
  return [collapsed, toggle];
}

export const isAnyKey = (key: string): key is string => key.length > 0;

/** Collapsed project keys. */
export function useSidebarV2CollapsedProjects(): readonly [
  ReadonlySet<string>,
  (projectKey: string) => void,
] {
  return useSidebarV2CollapsedKeys(SIDEBAR_V2_COLLAPSED_PROJECTS_STORAGE_KEY, isAnyKey);
}

/** Cards under a collapsed header stay hidden — except a keep-predicate match,
    so the open route thread cannot vanish behind a collapse the way the snoozed
    shelf keeps a deep-linked row. */
export function threadsVisibleInProjectSection<TThread>(input: {
  readonly threads: readonly TThread[];
  readonly collapsed: boolean;
  readonly keepThread: (thread: TThread) => boolean;
}): readonly TThread[] {
  if (!input.collapsed) return input.threads;
  return input.threads.filter(input.keepThread);
}

/**
 * Drop targeting for manual project reorder. The droppables are the section
 * headers alone, but a section is its header *and* the cards under it, so a
 * header's target extends down to the next header (or the end of the list):
 * whichever section the pointer is in is the one the drop lands beside.
 * Closest-centre would have handed a tall section's lower cards to the next
 * header, and drawn the drop edge there.
 *
 * Pure over the rects dnd-kit measured, so it can be tested with fakes:
 * `resolveSectionDropTarget` is the rule, the exported `CollisionDetection`
 * only adapts dnd-kit's argument shape to it.
 */
export function resolveSectionDropTarget<TId>(input: {
  /** Header droppables with their measured top edges, any order. */
  readonly headers: ReadonlyArray<{ readonly id: TId; readonly top: number }>;
  /** The pointer's y, or the dragged rect's centre when there is no pointer. */
  readonly y: number;
}): TId | null {
  const ordered = [...input.headers].sort((left, right) => left.top - right.top);
  const first = ordered[0];
  if (first === undefined) return null;
  let target = first;
  for (const header of ordered) {
    if (header.top <= input.y) target = header;
    else break;
  }
  return target.id;
}

export const sidebarV2ProjectSectionCollision: CollisionDetection = ({
  droppableContainers,
  droppableRects,
  pointerCoordinates,
  collisionRect,
}) => {
  const headers = droppableContainers.flatMap((container) => {
    const rect = droppableRects.get(container.id);
    return rect ? [{ id: container.id, top: rect.top, container }] : [];
  });
  const y = pointerCoordinates?.y ?? collisionRect.top + collisionRect.height / 2;
  const id = resolveSectionDropTarget({ headers, y });
  if (id === null) return [];
  const hit = headers.find((header) => header.id === id);
  return hit ? [{ id, data: { droppableContainer: hit.container, value: 0 } }] : [];
};
