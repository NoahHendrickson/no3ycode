import { useAtomValue } from "@effect/atom-react";
import {
  sourceControlClients,
  type ChangeRequestTerminology,
} from "@t3tools/client-runtime/source-control-clients";
import { selectEnvironmentQueryData } from "@t3tools/client-runtime/state/runtime";
import type {
  EnvironmentId,
  ProjectId,
  PullRequestDetail,
  PullRequestRef,
  ThreadPullRequestKey,
  ThreadPullRequestLink,
} from "@t3tools/contracts";
import { Atom, type AsyncResult } from "effect/reactivity";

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
  if (result._tag === "Initial") return "unknown" as const;
  const detail = selectEnvironmentQueryData(result);
  if (detail?.state !== "open" || detail.autoMergeEnabled !== true) return null;
  return {
    provider: detail.provider,
    hostAllowsDisable:
      detail.capabilities.actions.includes("disable-auto-merge") &&
      detail.viewerPermissions.actions.includes("disable-auto-merge"),
  };
};

/** Auto-merge on `link`, the thread's current PR: null when it is off or the PR isn't open,
 * "unknown" until its detail answers. Link snapshots don't carry auto-merge, so this reads the
 * detail the PR panel reads (same query, so the panel and the details card share the request). */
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

/** The open PRs Merge all would send, in one project: one key, so one atom reads them all. */
interface AutoMergeOnAnyKey {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly pullRequests: ReadonlyArray<ThreadPullRequestKey>;
}

const autoMergeOnAnyAtom = Atom.family((key: AutoMergeOnAnyKey) =>
  Atom.make((get) => {
    let unknown = false;
    for (const { host, repository, number } of key.pullRequests) {
      const armed = selectArmed(
        get(
          pullRequestEnvironment.detail({
            environmentId: key.environmentId,
            input: { projectId: key.projectId, host, repository, number, allowStale: false },
          }),
        ),
      );
      if (armed === "unknown") unknown = true;
      else if (armed !== null) return "on" as const;
    }
    return unknown ? ("unknown" as const) : ("off" as const);
  }),
);

/** Auto-merge across open PRs, as useThreadAutoMerge reads one: "on" when any has it on,
 * "unknown" until each answers, else "off". Merge all holds unless it is "off", as Merge does. */
export function useAutoMergeOnAny(
  environmentId: EnvironmentId | null,
  projectId: ProjectId | null,
  pullRequests: ReadonlyArray<ThreadPullRequestKey>,
): "on" | "off" | "unknown" {
  return useAtomValue(
    environmentId === null || projectId === null || pullRequests.length === 0
      ? AUTO_MERGE_OFF
      : autoMergeOnAnyAtom({
          environmentId,
          projectId,
          pullRequests: pullRequests.map(({ host, repository, number }) => ({
            host,
            repository,
            number,
          })),
        }),
  );
}

const AUTO_MERGE_OFF = Atom.make("off" as const);
