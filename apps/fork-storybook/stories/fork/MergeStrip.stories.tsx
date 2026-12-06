import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId, ProviderDriverKind } from "@t3tools/contracts";

import {
  prStatusIndicator,
  ThreadPullRequestBadgeControl,
} from "~/components/ThreadStatusIndicators";
import { PullRequestChipControl } from "~/custom/ComposerPullRequestChip";
import {
  resolvePullRequestChipChecks,
  resolvePullRequestChipState,
} from "~/custom/composerPullRequestChip.logic";
import {
  ForkMergeStripLineView,
  ForkMergeStripView,
  ForkThreadRowMark,
} from "~/custom/threadLaunchCards/threadCardViews";

import { Row, Stack } from "../Specimen.tsx";

const noop = () => {};

type Merge = {
  readonly number: number;
  readonly title: string;
  readonly thread: string;
  readonly additions: number;
  readonly deletions: number;
  readonly note?: string;
};

const MERGES: ReadonlyArray<Merge> = [
  {
    number: 671,
    title: "Sync upstream main (2026-12-05)",
    thread: "Scope upstream sync #3",
    additions: 4182,
    deletions: 1377,
  },
  {
    number: 673,
    title: "Stuck threads get one needs-you card",
    thread: "Stuck thread prompts",
    additions: 412,
    deletions: 96,
  },
  {
    number: 674,
    title: "Tile keeps toned art",
    thread: "Favicon tiles keep their tones",
    additions: 58,
    deletions: 12,
  },
];

const LONG: Merge = {
  number: 675,
  title:
    "fix(web): stuck threads with an open ask and two or more waiting PRs fold into one needs-you card",
  thread: "Stuck thread prompts",
  additions: 412,
  deletions: 96,
};

const FAILED: Merge = {
  ...LONG,
  title: "Tile keeps toned art",
  note: "Provider process exited with code 1",
};

/** ForkLinkPullRequestChip's render for a merged PR: the composer's chip, scoped to that PR. */
function MergedChip(props: { readonly merge: Merge }) {
  const pr = {
    number: props.merge.number,
    title: props.merge.title,
    url: `https://github.com/NoahHendrickson/no3ycode/pull/${props.merge.number}`,
    baseRef: "custom",
    headRef: "t3/story",
    state: "merged" as const,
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
            snapshot: { state: pr.state, checksState: null },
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
      onOpenList={noop}
      onOpenPullRequest={(event) => event.preventDefault()}
    />
  );
}

function Line(props: { readonly merge: Merge }) {
  const { merge } = props;
  return (
    <ForkMergeStripLineView
      pullRequestChip={<MergedChip merge={merge} />}
      title={merge.title}
      mark={
        <ForkThreadRowMark
          provider={{
            environmentId: EnvironmentId.make("story"),
            instanceId: "claudeAgent",
            driver: ProviderDriverKind.make("claudeAgent"),
          }}
          status={
            merge.note === undefined
              ? { label: "Done", tone: "done", mark: "dot" }
              : { label: "Failed", tone: "failed", mark: "dot" }
          }
          seed={`merge-strip-${merge.number}`}
        />
      }
      threadTitle={merge.thread}
      statusLabel={merge.note === undefined ? "Done" : "Failed"}
      note={merge.note ?? null}
      additions={merge.additions}
      deletions={merge.deletions}
      onOpenThread={noop}
    />
  );
}

function MergeStrip(props: { readonly merges: ReadonlyArray<Merge> }) {
  return (
    <ForkMergeStripView>
      {props.merges.map((merge) => (
        <Line key={merge.number} merge={merge} />
      ))}
    </ForkMergeStripView>
  );
}

const meta = {
  title: "Fork/Merge strip",
  component: MergeStrip,
  tags: ["autodocs"],
  parameters: { surface: "stage" },
  args: { merges: MERGES.slice(0, 1) },
  decorators: [(Story) => <div className="w-[45rem] max-w-full">{Story()}</div>],
} satisfies Meta<typeof MergeStrip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

/** Merged threads under a reply, a line each in place of their rows: the composer's PR chip, the
    PR's title, a slice of the thread's title (whole on hover; a click opens it), then the diff,
    which hides below 28rem and gives way to what a failed or busy thread says. */
export const States: Story = {
  render: () => (
    <Stack gap={6}>
      <Row label="One merge">
        <div className="w-[45rem] max-w-full">
          <MergeStrip merges={MERGES.slice(0, 1)} />
        </div>
      </Row>
      <Row label="Several">
        <div className="w-[45rem] max-w-full">
          <MergeStrip merges={MERGES} />
        </div>
      </Row>
      <Row label="Long title">
        <div className="w-[45rem] max-w-full">
          <MergeStrip merges={[LONG]} />
        </div>
      </Row>
      <Row label="Failed since">
        <div className="w-[45rem] max-w-full">
          <MergeStrip merges={[FAILED]} />
        </div>
      </Row>
      <Row label="Narrow">
        <div className="w-[22rem]">
          <MergeStrip merges={MERGES} />
        </div>
      </Row>
    </Stack>
  ),
};
