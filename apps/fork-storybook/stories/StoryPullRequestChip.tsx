import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { PullRequestChecksState } from "@t3tools/contracts/pullRequest";

import {
  prStatusIndicator,
  ThreadPullRequestBadgeControl,
} from "~/components/ThreadStatusIndicators";
import { PullRequestChipControl } from "~/custom/ComposerPullRequestChip";
import {
  resolvePullRequestChipChecks,
  resolvePullRequestChipState,
} from "~/custom/composerPullRequestChip.logic";

/** The composer's PR chip, its PR handed in: ComposerPullRequestChip's render, and
    ForkLinkPullRequestChip's in a conversation's cards. */
export function StoryPullRequestChip(props: {
  readonly number: number;
  readonly title: string;
  readonly state: "open" | "draft" | "merged" | "closed";
  readonly checks: PullRequestChecksState | null;
}) {
  const { checks, ...shown } = props;
  const pr = {
    ...shown,
    url: `https://github.com/NoahHendrickson/no3ycode/pull/${props.number}`,
    baseRef: "custom",
    headRef: "t3/story",
    state: props.state === "draft" ? ("open" as const) : props.state,
    isDraft: props.state === "draft",
  };
  return (
    <ThreadPullRequestBadgeControl
      environmentId={EnvironmentId.make("story")}
      projectId={null}
      render={
        <PullRequestChipControl
          checks={resolvePullRequestChipChecks({
            badge: null,
            snapshot: { state: pr.state, checksState: checks },
          })}
          size="xs"
          data-fork-composer-status-chip="pull-request"
          data-fork-pr-chip
          data-pr-state={resolvePullRequestChipState({ badge: null, pr, pullRequests: [] })}
        />
      }
      badge={null}
      pullRequests={[]}
      number={pr.number}
      url={pr.url}
      status={prStatusIndicator(pr, undefined)}
      onOpenList={() => {}}
      onOpenPullRequest={(event) => event.preventDefault()}
    />
  );
}
