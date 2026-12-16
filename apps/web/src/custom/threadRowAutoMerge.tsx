import { forkAutoMergeDetail } from "@t3tools/client-runtime/fork-merge-requests";
import { threadOwnedPullRequests } from "@t3tools/client-runtime/fork-owned-pull-requests";
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { PullRequestDetail } from "@t3tools/contracts";
import type { AsyncResult } from "effect/reactivity";

import type { PrStatusIndicator } from "~/components/ThreadStatusIndicators";
import {
  PullRequestGlyph,
  type PullRequestStatePresentation,
} from "~/components/pullRequest/pullRequestIcons";
import { pullRequestEnvironment } from "~/state/pullRequests";
import { useEnvironmentQuerySelector } from "~/state/query";
import type { IconSvgElement } from "./icons/hugeiconsFill";
import { HugeGlyph, type LucideIcon } from "./icons/lucide-hugeicons";

const branchBolt: IconSvgElement = [
  ["circle", { cx: 5, cy: 5, r: 2.6, stroke: "currentColor", key: "top" }],
  ["circle", { cx: 5, cy: 19, r: 2.6, stroke: "currentColor", key: "bottom" }],
  ["path", { d: "M5 8v8", stroke: "currentColor", key: "branch" }],
  [
    "path",
    {
      d: "M19 2 10 13h5l-2 9 9-12h-5Z",
      fill: "currentColor",
      stroke: "currentColor",
      strokeWidth: 1,
      key: "bolt",
    },
  ],
];

const AutoMergeIcon: LucideIcon = ({ weight: _weight, ...props }) => (
  <HugeGlyph {...props} data={branchBolt} filled={false} data-fork-pr-auto-merge="" />
);

function selectHostMerge<E>(result: AsyncResult.AsyncResult<PullRequestDetail, E>) {
  const detail = forkAutoMergeDetail(result);
  return detail !== null && detail !== "unknown" && !detail.isDraft;
}

export function threadMergeWatch(thread: EnvironmentThreadShell, url: string) {
  return threadOwnedPullRequests(thread).find(
    (link) =>
      link.watch?.until === "merged" &&
      (link.url === url || sourceControlClients.isSameChangeRequest(link.url, url)),
  );
}

export function useThreadRowAutoMerge<T extends PrStatusIndicator | PullRequestStatePresentation>(
  thread: EnvironmentThreadShell | null,
  url: string | undefined,
  state: T | null,
  enabled = true,
): T | null {
  const open = state?.Icon === PullRequestGlyph.pullRequest && url !== undefined;
  const watched = open && thread !== null && threadMergeWatch(thread, url) !== undefined;
  // Thread snapshots omit host auto-merge. Share the PR panel's query only where the watch
  // doesn't already answer, without subscribing the row to unrelated detail changes.
  const parsed =
    open && !watched && enabled ? sourceControlClients.parseChangeRequestUrl(url) : null;
  const hostMerge = useEnvironmentQuerySelector(
    thread !== null && parsed?.definition.kind === "github"
      ? pullRequestEnvironment.detail({
          environmentId: thread.environmentId,
          input: {
            projectId: thread.projectId,
            host: parsed.link.host,
            repository: parsed.link.repository,
            number: parsed.link.number,
            allowStale: false,
          },
        })
      : null,
    selectHostMerge,
  );
  if (!state || (!watched && !hostMerge)) return state;
  const reason = watched ? "Watching until merge" : "Auto-merge enabled";
  return {
    ...state,
    Icon: AutoMergeIcon,
    label: `${reason} · ${state.label}`,
    ...("tooltip" in state && { tooltip: `${state.tooltip} · ${reason}` }),
  };
}
