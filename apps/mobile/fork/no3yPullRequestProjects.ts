/**
 * The PR list's project filter as a set (.fork/customizations.yaml#no3y-pr-project-multiselect):
 * saved controls become the set once, as preferences load. Upstream's list logic in client-runtime
 * stays unedited (mobile-nitro compiles it), so this extends its schema and wraps its readers.
 */
import { pullRequestFilterProjects } from "@t3tools/client-runtime/pull-request-project-filter";
import {
  PullRequestListControls as SharedPullRequestListControls,
  PullRequestSavedView as SharedPullRequestSavedView,
  filterPullRequestList as filterSharedPullRequestList,
  pullRequestViewMatches as sharedPullRequestViewMatches,
} from "@t3tools/client-runtime/pull-request-list";
import {
  PULL_REQUEST_LIST_PROJECT_LIMIT,
  type PullRequestListEntry,
  type PullRequestListResult,
} from "@t3tools/contracts/pullRequest";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";

export const PullRequestListControls = Schema.Struct({
  ...SharedPullRequestListControls.fields,
  // Read only by sanitizePreferences, which turns the shared projectId pair into this set.
  projects: Schema.optional(
    Schema.Array(Schema.Struct({ projectId: Schema.String, environmentId: Schema.String })),
  ),
});
export type PullRequestListControls = typeof PullRequestListControls.Type;

export const PullRequestSavedView = Schema.Struct({
  ...SharedPullRequestSavedView.fields,
  controls: PullRequestListControls,
});
export type PullRequestSavedView = typeof PullRequestSavedView.Type;

export interface PullRequestProjectRef {
  readonly projectId: string;
  readonly environmentId: string;
}

/** A single `projectId` saved before the set becomes a one-project set; the pair is dropped. */
export function withPullRequestProjectSet(
  controls: PullRequestListControls,
): PullRequestListControls {
  const { projectId, projectEnvironmentId, ...rest } = controls;
  if (projectId === undefined && projectEnvironmentId === undefined) return controls;
  return rest.projects || !projectId || !projectEnvironmentId
    ? rest
    : { ...rest, projects: [{ projectId, environmentId: projectEnvironmentId }] };
}

export function pullRequestProjectSelected(
  selection: ReadonlyArray<PullRequestProjectRef>,
  project: PullRequestProjectRef,
) {
  return selection.some(
    (selected) =>
      selected.projectId === project.projectId && selected.environmentId === project.environmentId,
  );
}

export function toggledPullRequestProject(
  selection: ReadonlyArray<PullRequestProjectRef>,
  project: PullRequestProjectRef,
): ReadonlyArray<PullRequestProjectRef> | undefined {
  const next = pullRequestProjectSelected(selection, project)
    ? selection.filter((selected) => !pullRequestProjectSelected([selected], project))
    : [...selection, project].slice(0, PULL_REQUEST_LIST_PROJECT_LIMIT);
  return next.length ? next : undefined;
}

/** Selected project ids by environment; empty when no project narrows the list. */
export function pullRequestProjectIdsByEnvironment(
  controls: PullRequestListControls,
): ReadonlyMap<string, ReadonlyArray<string>> {
  const byEnvironment = new Map<string, string[]>();
  for (const project of controls.projects ?? []) {
    const ids = byEnvironment.get(project.environmentId);
    if (ids) ids.push(project.projectId);
    else byEnvironment.set(project.environmentId, [project.projectId]);
  }
  return byEnvironment;
}

/** Drops scratch projects from the selection; the rest of the set stays. */
export function withoutScratchProjectScope(
  controls: PullRequestListControls,
  projects: readonly { id: string; environmentId: string; isScratch?: true }[],
): PullRequestListControls {
  const selection = controls.projects ?? [];
  const kept = selection.filter(
    (selected) =>
      !projects.some(
        (project) =>
          project.isScratch &&
          project.id === selected.projectId &&
          project.environmentId === selected.environmentId,
      ),
  );
  return kept.length === selection.length
    ? controls
    : { ...controls, projects: kept.length ? kept : undefined };
}

type FilterProject = Parameters<typeof pullRequestFilterProjects>[0][number];

export function pullRequestProjectChoices<
  Project extends FilterProject & { readonly isScratch?: true },
>(
  projects: readonly Project[],
  input: {
    readonly environmentId: string | null;
    readonly controls: PullRequestListControls;
    readonly environmentLabels: ReadonlyMap<EnvironmentId, string>;
    readonly servesPullRequests: (environmentId: EnvironmentId) => boolean;
  },
) {
  const selection = input.controls.projects ?? [];
  const isSelected = (project: Project) =>
    pullRequestProjectSelected(selection, {
      projectId: project.id,
      environmentId: project.environmentId,
    });
  const candidates = projects.filter(
    (project) =>
      !project.isScratch &&
      (input.environmentId === null || project.environmentId === input.environmentId) &&
      (input.servesPullRequests(project.environmentId) || isSelected(project)),
  );
  // pullRequestFilterProjects keeps the first project it meets per repository (its one
  // `selectedProject` aside), so selected ones go first: every selected project stays listed.
  return pullRequestFilterProjects(
    [...candidates.filter(isSelected), ...candidates.filter((project) => !isSelected(project))],
    input.environmentLabels,
  );
}

/** Upstream's local filter, narrowed first to the selected projects. */
export function filterPullRequestList<
  Entry extends PullRequestListEntry & { environmentId?: string },
>(
  entries: readonly Entry[],
  controls: PullRequestListControls,
  viewers: PullRequestListResult["viewers"],
  query: string,
  localSearchHosts: ReadonlySet<string>,
  connectedEnvironmentIds?: ReadonlySet<string>,
  coveredRepositories?: ReadonlyMap<string, ReadonlySet<string>>,
) {
  const selection = controls.projects ?? [];
  return filterSharedPullRequestList(
    selection.length
      ? entries.filter((entry) =>
          pullRequestProjectSelected(selection, {
            projectId: entry.projectId,
            environmentId: entry.environmentId ?? "",
          }),
        )
      : entries,
    controls,
    viewers,
    query,
    localSearchHosts,
    connectedEnvironmentIds,
    coveredRepositories,
  );
}

export type PullRequestSavedViewScope = Pick<
  PullRequestSavedView,
  "environmentId" | "controls" | "query"
>;

const projectSetKey = (controls: PullRequestListControls) =>
  JSON.stringify(
    (controls.projects ?? [])
      .map((project) => JSON.stringify([project.environmentId, project.projectId]))
      .sort(),
  );

/** Upstream's saved-view match plus the project set, whatever order it was ticked in. */
export function pullRequestViewMatches(
  view: PullRequestSavedViewScope,
  scope: PullRequestSavedViewScope,
) {
  return (
    sharedPullRequestViewMatches(view, scope) &&
    projectSetKey(view.controls) === projectSetKey(scope.controls)
  );
}
