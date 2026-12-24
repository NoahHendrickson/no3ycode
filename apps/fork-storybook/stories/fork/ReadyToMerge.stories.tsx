import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";

import {
  ForkMergeRequestChipView,
  ForkThreadReadyToMergeView,
  ForkThreadRowMark,
} from "~/custom/threadLaunchCards/threadCardViews";

import { Row, Stack } from "../Specimen.tsx";
import { StoryPullRequestChip } from "../StoryPullRequestChip.tsx";

const noop = () => {};

const PR = {
  number: 572,
  title: "Ready-to-merge card asks the owning thread to merge",
  state: "open",
  checks: "passing",
} as const;

/** A launched thread whose PR is ready, as a sprint's conversation draws it. */
function ReadyToMerge(props: {
  readonly merge: "offered" | "sent" | "disabled" | "none";
  /** What the thread is doing, shown where Merge PR is not offered. */
  readonly note?: string;
}) {
  return (
    <ForkThreadReadyToMergeView
      pullRequestChip={<StoryPullRequestChip {...PR} />}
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
    thread is up to shows instead. A card under 36rem drops the PR's title. */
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
      <Row label="Tightest with both titles">
        <div className="w-[37rem] max-w-full">
          <ReadyToMerge merge="sent" />
        </div>
      </Row>
      <Row label="Narrow">
        <div className="w-[22rem]">
          <ReadyToMerge merge="offered" />
        </div>
      </Row>
      <Row label="Narrow, not offered">
        <div className="w-[22rem]">
          <ReadyToMerge merge="none" note="Running tests" />
        </div>
      </Row>
    </Stack>
  ),
};
