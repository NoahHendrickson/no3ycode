import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId, ProviderDriverKind } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { pullRequestLookOf } from "~/custom/ComposerPullRequestChip";
import { BotThreadRowTrailingView } from "~/custom/bots/BotThreadRowActions";
import { BotThreadsCompactRowView } from "~/custom/bots/BotThreadsCompactRow";
import type { ThreadRowActions } from "~/custom/threadRowActions";

type CardProps = ComponentProps<typeof BotThreadsCompactRowView>;

const noop = () => {};
const STORY_ENVIRONMENT = EnvironmentId.make("story");
const NEON = {
  environmentId: STORY_ENVIRONMENT,
  instanceId: "antigravity",
  driver: ProviderDriverKind.make("antigravity"),
  label: "Gemini 4 Neon",
  effort: "High",
};
const OPUS = {
  environmentId: STORY_ENVIRONMENT,
  instanceId: "claudeAgent",
  driver: ProviderDriverKind.make("claudeAgent"),
  label: "Opus 5.5",
  effort: "High",
};
const OPEN_CI_PENDING = {
  number: 415,
  ...pullRequestLookOf({ state: "open", isDraft: false, checksState: "pending" }),
};
const MERGED = pullRequestLookOf({ state: "merged", isDraft: false, checksState: null });

/** A card's sidebar row actions: pin, snooze and settle, in the time's place on hover. */
const CARD_ACTIONS: ThreadRowActions = {
  unpin: false,
  pin: true,
  snooze: true,
  settle: true,
  unsettle: false,
  wake: false,
};

function slot(time: string, actions = CARD_ACTIONS, pinned = false) {
  return (
    <BotThreadRowTrailingView
      time={time}
      pinned={pinned}
      actions={actions}
      environmentId={STORY_ENVIRONMENT}
      timestampFormat="locale"
      onAction={noop}
      onSnooze={noop}
    />
  );
}

const WORKING: CardProps = {
  status: { label: "Working", tone: "working", mark: "working" },
  seed: "sprint-card-story",
  title: "Fix flaky cart hydration test",
  time: "17m",
  pullRequests: [OPEN_CI_PENDING],
  model: NEON,
  statusLine: "I'm looking for where the prompt row is rendered, the part that pads it",
  current: false,
  onOpen: noop,
};

const CARDS: ReadonlyArray<readonly [string, CardProps]> = [
  ["Working, thought", WORKING],
  ["Working, command", { ...WORKING, statusLine: "Running vp" }],
  [
    "Working, no PR",
    {
      ...WORKING,
      title: "Audit the sprint panel's empty states",
      time: "4m",
      pullRequests: [],
      model: OPUS,
      statusLine: "Reading how the panel lists a sprint's threads",
    },
  ],
  [
    "Waiting",
    {
      ...WORKING,
      status: { label: "Waiting", mark: "monitoring" },
      title: "Bump the model manifest",
      time: "32m",
      statusLine: "Waiting on CI",
    },
  ],
  [
    "Done",
    {
      ...WORKING,
      status: { label: "Done", tone: "done", mark: "dot" },
      title: "Ready-to-merge card asks its thread",
      time: "1h",
      pullRequests: [
        {
          number: 572,
          ...pullRequestLookOf({ state: "open", isDraft: false, checksState: "passing" }),
        },
        { number: 566, ...MERGED },
      ],
      model: OPUS,
      statusLine: null,
    },
  ],
  [
    "Done, no PR",
    {
      ...WORKING,
      status: null,
      title: "Research the composer's 44px rest height",
      time: "3h",
      pullRequests: [],
      model: OPUS,
      statusLine: null,
    },
  ],
  ["Current", { ...WORKING, current: true }],
  [
    "Pinned",
    {
      ...WORKING,
      title: "Pin the sprint's flaky test",
      trailing: slot("17m", { ...CARD_ACTIONS, pin: false, unpin: true }, true),
    },
  ],
  [
    "Settled",
    {
      ...WORKING,
      status: null,
      title: "Retire the old usage meter",
      time: "2d",
      pullRequests: [],
      statusLine: null,
      trailing: slot("2d", {
        ...CARD_ACTIONS,
        pin: false,
        snooze: false,
        settle: false,
        unsettle: true,
      }),
    },
  ],
];

const meta = {
  title: "Fork/Sprint thread card",
  component: BotThreadsCompactRowView,
  tags: ["autodocs"],
  parameters: { surface: "sidebar" },
  args: { ...WORKING, trailing: slot(WORKING.time) },
  decorators: [(Story) => <ul className="w-80">{Story()}</ul>],
} satisfies Meta<typeof BotThreadsCompactRowView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

/** A sprint's (and a coordinator's) threads as their panel lists them: status, title and age;
    its PR chip and model; under the mark's arm, what the thread is doing. Hovered, the age gives
    way to the sidebar row's actions; a pinned thread keeps the sidebar's filled pin. */
export const States: Story = {
  render: () => (
    <>
      {CARDS.map(([name, card]) => (
        <BotThreadsCompactRowView
          key={name}
          {...card}
          seed={name}
          trailing={card.trailing ?? slot(card.time)}
        />
      ))}
    </>
  ),
};

/** The panel's Compact cards setting (its section headers' gear): each card's title line alone,
    its own pull request's mark riding ahead of the age. */
export const Compact: Story = {
  render: () => (
    <>
      {CARDS.map(([name, card]) => (
        <BotThreadsCompactRowView
          key={name}
          {...card}
          compact
          seed={name}
          trailing={card.trailing ?? slot(card.time)}
        />
      ))}
    </>
  ),
};
