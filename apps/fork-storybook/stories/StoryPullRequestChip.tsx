import { EnvironmentId, type PullRequestChecksState } from "@t3tools/contracts";

import {
  prStatusIndicator,
  ThreadPullRequestBadgeControl,
} from "~/components/ThreadStatusIndicators";
import { PullRequestChipControl } from "~/custom/ComposerPullRequestChip";
import {
  resolvePullRequestChipChecks,
  resolvePullRequestChipState,
} from "~/custom/composerPullRequestChip.logic";

/** ForkLinkPullRequestChip's render, the PR handed in: the composer's chip for one PR, as every
    card in a conversation draws it. */
export function StoryPullRequestChip(props: {
  readonly number: number;
  readonly title: string;
  readonly state: "open" | "merged";
  readonly checks: PullRequestChecksState | null;
}) {
  const { checks, ...shown } = props;
  const pr = {
    ...shown,
    url: `https://github.com/NoahHendrickson/no3ycode/pull/${props.number}`,
    baseRef: "custom",
    headRef: "t3/story",
    isDraft: false,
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
