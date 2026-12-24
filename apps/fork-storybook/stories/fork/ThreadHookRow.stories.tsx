import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ComponentProps } from "react";

import { pullRequestLookOf } from "~/custom/ComposerPullRequestChip";
import type { BotThreadRowChip } from "~/custom/bots/BotThreadRowChips";
import type { SidebarV2TopStatusMark } from "~/custom/SidebarV2StatusIndicator";
import { FORK_THREAD_CARD_SURFACE } from "~/custom/threadLaunchCards/cardSurface";
import {
  ForkThreadHookRowView,
  ForkThreadRowMark,
  HookedCard,
  PendingLaunchRow,
} from "~/custom/threadLaunchCards/threadCardViews";

import { Stack } from "../Specimen.tsx";

type RowProps = ComponentProps<typeof ForkThreadHookRowView>;
/** A row as a story sets it up: its provider and status, which the row draws as one badged mark. */
type RowSetup = Omit<RowProps, "mark" | "statusLabel"> & {
  readonly provider: "claudeAgent" | "antigravity";
  readonly status: SidebarV2TopStatusMark | null;
  readonly seed: string;
};

const noop = () => {};

/** A thread row's mark, as the app draws it: the provider wearing the thread's status. */
function rowMark(
  driver: "claudeAgent" | "antigravity",
  status: SidebarV2TopStatusMark | null,
  seed: string,
) {
  return (
    <ForkThreadRowMark
      provider={{
        environmentId: EnvironmentId.make("story"),
        instanceId: driver,
        driver: ProviderDriverKind.make(driver),
      }}
      status={status}
      seed={seed}
    />
  );
}

/** The row's props from a setup: the provider mark wearing the status, and the status's name. */
function rowProps({ provider, status, seed, ...rest }: RowSetup): RowProps {
  return {
    ...rest,
    mark: rowMark(provider, status, seed),
    statusLabel: status?.label ?? null,
  };
}

function pullRequest(
  number: number,
  state: "open" | "draft" | "merged" | "closed",
  checks: "passing" | "pending" | "failing" | null = null,
): BotThreadRowChip {
  return {
    url: `https://github.com/NoahHendrickson/no3ycode/pull/${number}`,
    number,
    prTitle: "Thread rows read their PRs live",
    ...pullRequestLookOf({
      state: state === "draft" ? "open" : state,
      isDraft: state === "draft",
      checksState: checks,
    }),
  };
}

const BASE: RowSetup = {
  kind: "started",
  provider: "claudeAgent",
  title: "Tighten the design lint",
  status: { label: "Done", tone: "done", mark: "dot" },
  seed: "hook-row-story",
  error: null,
  chips: [],
  onOpenPullRequest: (event) => event.preventDefault(),
  activity: null,
  onOpenThread: noop,
};

const ROWS: ReadonlyArray<readonly [string, Partial<RowSetup>]> = [
  ["Idle", { status: null, title: "Draft the release notes" }],
  [
    "Working",
    { status: { label: "Working", tone: "working", mark: "working" }, title: "Run the web tests" },
  ],
  [
    "Needs input",
    {
      status: { label: "Needs input", tone: "input", mark: "dot" },
      title: "Pick the onboarding tone",
      provider: "antigravity",
    },
  ],
  [
    "Failed",
    {
      status: { label: "Failed", tone: "failed", mark: "dot" },
      title: "Release smoke check",
      error: "Provider exited: usage limit reached",
    },
  ],
  ["Open PR, CI running", { chips: [pullRequest(575, "open", "pending")] }],
  ["Open PR, CI passing", { chips: [pullRequest(576, "open", "passing")] }],
  ["Open PR, CI failing", { chips: [pullRequest(577, "open", "failing")] }],
  ["Draft PR", { chips: [pullRequest(578, "draft")] }],
  ["Merged PR", { chips: [pullRequest(570, "merged")] }],
  ["Closed PR", { chips: [pullRequest(568, "closed")] }],
  ["Several PRs", { chips: [pullRequest(579, "open", "passing"), pullRequest(572, "merged")] }],
  [
    "Activity",
    {
      status: { label: "Working", tone: "working", mark: "working" },
      title: "Fix the flaky shard",
      chips: [pullRequest(580, "open", "pending")],
      activity: "Waiting on CI",
    },
  ],
];

const meta = {
  title: "Fork/Thread hook row",
  component: ForkThreadHookRowView,
  tags: ["autodocs"],
  parameters: { surface: "timeline" },
  args: rowProps(BASE),
  decorators: [(Story) => <div className="w-xl max-w-full">{Story()}</div>],
} satisfies Meta<typeof ForkThreadHookRowView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

/** A thread a sprint or coordinator started, as the conversation lists it under the reply that
    started it: its provider mark wearing its status, title, its PRs as row chips, then what its background work
    is doing. A failed thread says why after its mark. */
export const States: Story = {
  render: () => (
    <Stack gap={1}>
      {ROWS.map(([name, row]) => (
        <ForkThreadHookRowView key={name} {...rowProps({ ...BASE, ...row, seed: name })} />
      ))}
    </Stack>
  ),
};

/** A launch whose thread has no id yet: starting, or the call failed. */
export const PendingLaunch: Story = {
  name: "Pending launch",
  render: () => (
    <Stack gap={1}>
      <PendingLaunchRow
        launch={{
          title: "Audit the sidebar labels",
          threadId: null,
          environmentId: null,
          callStatus: "starting",
        }}
      />
      <PendingLaunchRow
        launch={{
          title: "Bump the model manifest",
          threadId: ThreadId.make("story-failed"),
          environmentId: null,
          callStatus: "failed",
        }}
      />
    </Stack>
  ),
};

/** The row heading a card under it: its arm turns down onto the card, set in from its edge. */
export const ArmDown: Story = {
  name: "Arm down over a card",
  render: () => (
    <HookedCard row={<ForkThreadHookRowView {...rowProps(BASE)} arm="down" />}>
      <div
        className={`${FORK_THREAD_CARD_SURFACE} w-fit max-w-xl px-3 py-2.5 text-sm text-muted-foreground`}
      >
        The card the row heads
      </div>
    </HookedCard>
  ),
};
