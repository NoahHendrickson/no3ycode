import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId, ProviderDriverKind } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { PullRequestRowChip, pullRequestLookOf } from "~/custom/ComposerPullRequestChip";
import {
  ForkMergeAllChipView,
  ForkMergeCardLineView,
  ForkMergeRequestChipView,
  ForkMergeCardView,
  ForkThreadRowMark,
} from "~/custom/threadLaunchCards/threadCardViews";

import { Row, Stack } from "../Specimen.tsx";

const noop = () => {};

type Pr = {
  readonly number: number;
  readonly title: string;
  readonly state: "open" | "merged";
  readonly checks: "passing" | "pending" | "failing";
};

const PRS = {
  ios: { number: 660, title: "iOS PR chip missing CI label", state: "merged", checks: "passing" },
  cards: { number: 661, title: "Simpler project thread cards", state: "open", checks: "pending" },
  icons: { number: 659, title: "Project icons from favicons", state: "open", checks: "passing" },
  rename: {
    number: 658,
    title: "Rename sprints → projects, projects → folders",
    state: "open",
    checks: "passing",
  },
} as const satisfies Record<string, Pr>;

function Line(props: {
  readonly pr: Pr;
  readonly stage: string;
  readonly tone: ComponentProps<typeof ForkMergeCardLineView>["tone"];
  readonly working?: boolean;
  /** The line offers its own Merge PR. */
  readonly merge?: boolean;
}) {
  const { pr } = props;
  return (
    <ForkMergeCardLineView
      mark={
        <ForkThreadRowMark
          provider={{
            environmentId: EnvironmentId.make("story"),
            instanceId: "claudeAgent",
            driver: ProviderDriverKind.make("claudeAgent"),
          }}
          status={
            props.working === true
              ? { label: "Working", mark: "working" }
              : { label: "Waiting", mark: "monitoring" }
          }
          seed={`merge-card-${pr.number}`}
        />
      }
      chip={
        <PullRequestRowChip
          number={pr.number}
          prTitle={pr.title}
          {...pullRequestLookOf({ state: pr.state, isDraft: false, checksState: pr.checks })}
          onClick={noop}
        />
      }
      title={pr.title}
      stage={props.stage}
      action={
        props.merge === true ? (
          <ForkMergeRequestChipView sent={false} disabled={false} onClick={noop} />
        ) : null
      }
      tone={props.tone}
      onOpenThread={noop}
    />
  );
}

/** Four PRs merging one after another, as a sprint's conversation shows them. */
function MergeCard(props: {
  readonly state: "ready" | "at-work" | "merging" | "failing" | "done";
}) {
  if (props.state === "ready") {
    return (
      <ForkMergeCardView
        kind="ready"
        title="4 ready to merge into custom"
        aside={<ForkMergeAllChipView sent={false} disabled={false} onClick={noop} />}
        lines={
          <>
            <Line pr={{ ...PRS.ios, state: "open" }} stage="Ready" tone="later" />
            <Line pr={{ ...PRS.cards, checks: "passing" }} stage="Ready" tone="later" />
            <Line pr={PRS.icons} stage="Ready" tone="later" />
            <Line pr={PRS.rename} stage="Ready" tone="later" />
          </>
        }
      />
    );
  }
  if (props.state === "at-work") {
    return (
      <ForkMergeCardView
        kind="ready"
        title="3 ready to merge into custom"
        aside={<ForkMergeAllChipView sent={false} disabled onClick={noop} />}
        lines={
          <>
            <Line pr={{ ...PRS.ios, state: "open" }} stage="Ready" tone="later" merge />
            <Line pr={PRS.cards} stage="Working" tone="later" working />
            <Line pr={PRS.icons} stage="Ready" tone="later" merge />
          </>
        }
      />
    );
  }
  if (props.state === "done") {
    return (
      <ForkMergeCardView
        kind="merged"
        title="Merged 4 PRs into custom"
        aside={null}
        lines={null}
        onToggle={noop}
      />
    );
  }
  const failing = props.state === "failing";
  return (
    <ForkMergeCardView
      kind="queue"
      title="Merging into custom"
      aside={failing ? "2 of 4 merged" : "1 of 4 merged"}
      lines={
        <>
          <Line pr={PRS.ios} stage="Merged" tone="done" />
          {failing ? (
            <>
              <Line pr={{ ...PRS.cards, state: "merged" }} stage="Merged" tone="done" />
              <Line pr={{ ...PRS.icons, checks: "failing" }} stage="Checks failing" tone="failed" />
            </>
          ) : (
            <>
              <Line pr={PRS.cards} stage="Checks running" tone="now" working />
              <Line pr={PRS.icons} stage="After #661" tone="later" />
            </>
          )}
          <Line pr={PRS.rename} stage="After #659" tone="later" />
        </>
      }
    />
  );
}

const meta = {
  title: "Fork/Merge card",
  component: MergeCard,
  tags: ["autodocs"],
  parameters: { surface: "timeline" },
  args: { state: "merging" },
  argTypes: {
    state: {
      control: "inline-radio",
      options: ["ready", "at-work", "merging", "failing", "done"],
    },
  },
  decorators: [(Story) => <div className="w-[45rem] max-w-full">{Story()}</div>],
} satisfies Meta<typeof MergeCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

/** Two or more launched threads' PRs ready at once share one card, with Merge all in order in
    place of a Merge PR per thread; while one is at work, each ready line offers its own. Once the
    threads wait on each other's PRs it is the queue's checklist: each PR in merge order with
    where it stands. A finished queue folds to one line. */
export const States: Story = {
  render: () => (
    <Stack gap={6}>
      <Row label="Ready">
        <MergeCard state="ready" />
      </Row>
      <Row label="One at work">
        <MergeCard state="at-work" />
      </Row>
      <Row label="Merging">
        <MergeCard state="merging" />
      </Row>
      <Row label="A step fails">
        <MergeCard state="failing" />
      </Row>
      <Row label="Done">
        <MergeCard state="done" />
      </Row>
    </Stack>
  ),
};
