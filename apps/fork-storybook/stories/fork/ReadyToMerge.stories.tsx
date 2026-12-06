import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId, ProviderDriverKind } from "@t3tools/contracts";

import {
  prStatusIndicator,
  ThreadPullRequestBadgeControl,
} from "~/components/ThreadStatusIndicators";
import { PullRequestChipControl, pullRequestLookOf } from "~/custom/ComposerPullRequestChip";
import {
  ForkMergeRequestChipView,
  ForkThreadHookRowView,
  ForkThreadReadyToMergeView,
  ForkThreadRowMark,
} from "~/custom/threadLaunchCards/threadCardViews";

import { Row, Stack } from "../Specimen.tsx";

const noop = () => {};

const PR = {
  number: 572,
  title: "Ready-to-merge card asks the owning thread to merge",
  url: "https://github.com/NoahHendrickson/no3ycode/pull/572",
  baseRef: "custom",
  headRef: "t3/ready-merge-button-thread-message",
  state: "open",
  isDraft: false,
} as const;

/** The card's PR chip: the composer's chip for the thread's current PR, open, CI passing. */
function PullRequestChip() {
  return (
    <ThreadPullRequestBadgeControl
      environmentId={EnvironmentId.make("story")}
      projectId={null}
      render={
        <PullRequestChipControl
          checks="passing"
          size="xs"
          data-fork-composer-status-chip="pull-request"
          data-fork-pr-chip
          data-pr-state="open"
        />
      }
      badge={null}
      pullRequests={[]}
      number={PR.number}
      url={PR.url}
      status={prStatusIndicator(PR, undefined)}
      onOpenList={noop}
      onOpenPullRequest={(event) => event.preventDefault()}
    />
  );
}

/** A launched thread whose PR is ready, as a sprint's conversation draws it: the card, headed by
    the thread. */
function ReadyToMerge(props: { readonly merge: "offered" | "sent" | "disabled" | "none" }) {
  return (
    <ForkThreadReadyToMergeView
      head={
        <ForkThreadHookRowView
          kind="started"
          arm="none"
          mark={
            <ForkThreadRowMark
              provider={{
                environmentId: EnvironmentId.make("story"),
                instanceId: "claudeAgent",
                driver: ProviderDriverKind.make("claudeAgent"),
              }}
              status={{ label: "Done", tone: "done", mark: "dot" }}
              seed="ready-to-merge-story"
            />
          }
          title="Ready-to-merge card asks its thread"
          statusLabel="Done"
          error={null}
          activity={null}
          chips={[
            {
              url: "https://github.com/NoahHendrickson/no3ycode/pull/567",
              number: 567,
              prTitle: "Ready-to-merge line",
              ...pullRequestLookOf({ state: "merged", isDraft: false, checksState: null }),
            },
          ]}
          onOpenPullRequest={(event) => event.preventDefault()}
          onOpenThread={noop}
        />
      }
      pullRequestChip={<PullRequestChip />}
      mergeChip={
        props.merge === "none" ? null : (
          <ForkMergeRequestChipView
            sent={props.merge === "sent"}
            disabled={props.merge === "disabled"}
            onClick={noop}
          />
        )
      }
      onOpenThread={noop}
    />
  );
}

const meta = {
  title: "Fork/Ready to merge",
  component: ReadyToMerge,
  tags: ["autodocs"],
  parameters: { surface: "stage" },
  args: { merge: "offered" },
  argTypes: {
    merge: { control: "inline-radio", options: ["offered", "sent", "disabled", "none"] },
  },
  decorators: [(Story) => <div className="w-xl max-w-full">{Story()}</div>],
} satisfies Meta<typeof ReadyToMerge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

/** A launched thread's PR, ready to merge: one card, headed by the thread's mark and title (and
    its other PRs), holding the PR's chip, Merge PR, and Go to thread, with no row or arm above it.
    Merge PR asks the thread to merge and holds on "Sent to thread" until the thread runs; it is
    disabled without the operate scope, and gone while auto-merge is set or the PR is stacked. */
export const States: Story = {
  render: () => (
    <Stack gap={6}>
      <Row label="Merge PR">
        <ReadyToMerge merge="offered" />
      </Row>
      <Row label="Sent to thread">
        <ReadyToMerge merge="sent" />
      </Row>
      <Row label="No operate scope">
        <ReadyToMerge merge="disabled" />
      </Row>
      <Row label="Auto-merge or stacked">
        <ReadyToMerge merge="none" />
      </Row>
    </Stack>
  ),
};
