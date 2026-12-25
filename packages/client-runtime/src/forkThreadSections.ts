/**
 * Bucketing active threads by project, for every client's folder grouping — see
 * `.fork/customizations.yaml#sidebar-v2-project-grouping` and `#no3y-thread-grouping`.
 */

/** Threads with no group: their project was just deleted, or its environment has not loaded yet.
    Without a header of their own they would read as part of the last project. Its display name is
    null, so the label stays with each client. */
export const UNGROUPED_PROJECT_KEY = "fork:ungrouped";

/** Structural on purpose: the three fields grouping reads off upstream's
    logical project snapshot, no more. */
export interface SidebarV2GroupableProject {
  readonly projectKey: string;
  readonly displayName: string;
  readonly memberProjectRefs: ReadonlyArray<{
    readonly environmentId: string;
    readonly projectId: string;
  }>;
}

export interface SidebarV2GroupableThread {
  readonly environmentId: string;
  readonly projectId: string;
}

/** A run of cards under one optional header. Flat is `header: null`, so there
    is no second list shape and no mode flag to keep in step. `kind` tells it
    apart from a status section (`SidebarV2StatusSection`). */
export interface SidebarV2ActiveSection<TThread, TProject> {
  readonly kind: "project";
  readonly header: {
    readonly projectKey: string;
    /** Null for the unresolved-project section — see `UNGROUPED_PROJECT_KEY`. */
    readonly displayName: string | null;
    /** The project the section was built from; null like `displayName`. */
    readonly group: TProject | null;
  } | null;
  readonly threads: readonly TThread[];
}

/** Environment ids and project ids are both free-form strings, so the pair is
    joined on a separator neither can contain.
    Web's `sortLogicalProjectsForSidebar` (components/Sidebar.logic.ts) builds the identical
    NUL-joined ref → projectKey map and discards it; the two must agree on what a ref key is. */
function projectRefKey(environmentId: string, projectId: string): string {
  return `${environmentId}\u0000${projectId}`;
}

/** Each project ref's group key. Apart from the bucketing so a caller can memoize it on the
    projects alone, which change far less often than the threads. */
export function createProjectRefIndex(
  projectGroups: readonly SidebarV2GroupableProject[],
): ReadonlyMap<string, string> {
  const index = new Map<string, string>();
  for (const group of projectGroups) {
    for (const ref of group.memberProjectRefs) {
      index.set(projectRefKey(ref.environmentId, ref.projectId), group.projectKey);
    }
  }
  return index;
}

/** Splits sorted active threads into the sections the list paints: one without a header when not
    grouped, else one per project in the order given, which is the user's own. Threads keep their
    order inside a section, and projects without threads are left out. */
export function buildActiveThreadSections<
  TThread extends SidebarV2GroupableThread,
  TProject extends SidebarV2GroupableProject,
>(input: {
  readonly threads: readonly TThread[];
  readonly projectGroups: readonly TProject[];
  readonly projectRefIndex: ReadonlyMap<string, string>;
  readonly grouped: boolean;
}): ReadonlyArray<SidebarV2ActiveSection<TThread, TProject>> {
  if (!input.grouped) return [{ kind: "project", header: null, threads: input.threads }];

  const threadsByProjectKey = new Map<string, TThread[]>();
  for (const thread of input.threads) {
    const projectKey =
      input.projectRefIndex.get(projectRefKey(thread.environmentId, thread.projectId)) ??
      UNGROUPED_PROJECT_KEY;
    const existing = threadsByProjectKey.get(projectKey);
    if (existing) {
      existing.push(thread);
    } else {
      threadsByProjectKey.set(projectKey, [thread]);
    }
  }

  const sections: SidebarV2ActiveSection<TThread, TProject>[] = [];
  for (const group of input.projectGroups) {
    const grouped = threadsByProjectKey.get(group.projectKey);
    if (grouped === undefined) continue;
    sections.push({
      kind: "project",
      header: { projectKey: group.projectKey, displayName: group.displayName, group },
      threads: grouped,
    });
  }
  const ungrouped = threadsByProjectKey.get(UNGROUPED_PROJECT_KEY);
  if (ungrouped !== undefined) {
    sections.push({
      kind: "project",
      header: { projectKey: UNGROUPED_PROJECT_KEY, displayName: null, group: null },
      threads: ungrouped,
    });
  }
  return sections;
}
