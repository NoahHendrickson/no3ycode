import type { Preferences, PullRequestSavedView } from "../../persistence/mobile-preferences";

/* fork:begin no3y-pr-project-multiselect — see .fork/customizations.yaml#no3y-pr-project-multiselect */
// Upstream's match plus the `projects` set (upstream's compares the single projectId pair).
export {
  pullRequestViewMatches,
  type PullRequestSavedViewScope,
} from "../../../fork/no3yPullRequestProjects";
/* fork:end no3y-pr-project-multiselect */

/** Apply environment and controls in one preference write, retaining other environments' controls. */
export function pullRequestSavedViewPreferences(current: Preferences, view: PullRequestSavedView) {
  return {
    pullRequestListFilters: {
      environmentId: view.environmentId,
      controls: {
        ...current.pullRequestListFilters?.controls,
        [view.environmentId ?? ""]: view.controls,
      },
    },
  };
}
