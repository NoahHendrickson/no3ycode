import { useAtomValue } from "@effect/atom-react";
import { forkAutoMergeDetail } from "@t3tools/client-runtime/fork-merge-requests";
import {
  sourceControlClients,
  type ChangeRequestTerminology,
} from "@t3tools/client-runtime/source-control-clients";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { PullRequestDetail, PullRequestRef } from "@t3tools/contracts/pullRequest";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import type * as AsyncResult from "effect/reactivity/AsyncResult";

import { pullRequestEnvironment } from "~/state/pullRequests";
import { useEnvironmentQuerySelector } from "~/state/query";

export interface ThreadAutoMerge {
  readonly reference: PullRequestRef;
  readonly url: string;
  readonly terminology: ChangeRequestTerminology;
  /** The host offers turning it off, this viewer may, and the environment allows writes. */
  readonly canDisable: boolean;
}

const selectArmed = <E>(result: AsyncResult.AsyncResult<PullRequestDetail, E>) => {
  const detail = forkAutoMergeDetail(result);
  if (detail === null || detail === "unknown") return detail;
  return {
    provider: detail.provider,
    hostAllowsDisable:
      detail.capabilities.actions.includes("disable-auto-merge") &&
      detail.viewerPermissions.actions.includes("disable-auto-merge"),
  };
};

/** Auto-merge on `link`, the thread's current PR: null when it is off or the PR isn't open,
 * "unknown" until its detail answers. Disabling it needs the viewer permissions in the PR panel's detail query. */
export function useThreadAutoMerge(
  environmentId: EnvironmentId,
  projectId: ProjectId | null | undefined,
  link: ThreadPullRequestLink | null,
): ThreadAutoMerge | "unknown" | null {
  const open = projectId != null && link?.snapshot?.state === "open" ? link : null;
  const reference =
    open === null || projectId == null
      ? null
      : { projectId, host: open.host, repository: open.repository, number: open.number };
  const armed = useEnvironmentQuerySelector(
    reference === null
      ? null
      : pullRequestEnvironment.detail({
          environmentId,
          input: { ...reference, allowStale: false },
        }),
    selectArmed,
  );
  const canWrite = useAtomValue(pullRequestEnvironment.runAction.permissionAtom(environmentId));
  if (open === null || reference === null || armed === null) return null;
  if (armed === "unknown") return "unknown";
  return {
    reference,
    url: open.url,
    terminology: sourceControlClients.get(armed.provider).changeRequest,
    canDisable: armed.hostAllowsDisable && canWrite,
  };
}
