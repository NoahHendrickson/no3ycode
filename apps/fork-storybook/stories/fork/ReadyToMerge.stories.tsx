import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId, ProviderDriverKind } from "@t3tools/contracts";

import {
  prStatusIndicator,
  ThreadPullRequestBadgeControl,
} from "~/components/ThreadStatusIndicators";
import { PullRequestChipControl } from "~/custom/ComposerPullRequestChip";
import {
  ForkMergeRequestChipView,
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

/** A launched thread whose PR is ready, as a sprint's conversation draws it. */
function ReadyToMerge(props: {
  readonly merge: "offered" | "sent" | "disabled" | "none";
  /** What the thread is doing, shown where Merge PR is not offered. */
  readonly note?: string;
}) {
  return (
    <ForkThreadReadyToMergeView
      pullRequestChip={<PullRequestChip />}
      title={PR.title}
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
      threadTitle="Merge button asks its thread"
      statusLabel="Done"
      note={props.note ?? null}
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
  parameters: { surface: "timeline" },
  args: { merge: "offered" },
  argTypes: {
    merge: { control: "inline-radio", options: ["offered", "sent", "disabled", "none"] },
  },
  decorators: [(Story) => <div className="w-[45rem] max-w-full">{Story()}</div>],
} satisfies Meta<typeof ReadyToMerge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

/** Merge PR holds on "Sent to thread" until the thread runs. It is disabled without the operate
    scope. While auto-merge is set, the PR is stacked or the thread is busy or failed again, what the
    thread is up to shows instead. A card under 36rem takes two rows. */
export const States: Story = {
  render: () => (
    <Stack gap={6}>
      <Row label="Merge PR">
        <div className="w-[45rem] max-w-full">
          <ReadyToMerge merge="offered" />
        </div>
      </Row>
      <Row label="Sent to thread">
        <div className="w-[45rem] max-w-full">
          <ReadyToMerge merge="sent" />
        </div>
      </Row>
      <Row label="No operate scope">
        <div className="w-[45rem] max-w-full">
          <ReadyToMerge merge="disabled" />
        </div>
      </Row>
      <Row label="Not offered, or held">
        <div className="w-[45rem] max-w-full">
          <ReadyToMerge merge="none" note="Running tests" />
        </div>
      </Row>
      <Row label="Tightest one line">
        <div className="w-[37rem] max-w-full">
          <ReadyToMerge merge="sent" />
        </div>
      </Row>
      <Row label="Narrow">
        <div className="w-[22rem]">
          <ReadyToMerge merge="offered" />
        </div>
      </Row>
    </Stack>
  ),
};
