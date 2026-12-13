import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId, ProviderDriverKind } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { pullRequestLookOf } from "~/custom/ComposerPullRequestChip";
import { SidebarV2IconButton } from "~/custom/SidebarV2IconButton";
import { SlidersHorizontalIcon } from "~/custom/icons/lucide-hugeicons";
import { BotThreadRowTrailingView } from "~/custom/bots/BotThreadRowActions";
import { BotThreadsCardView } from "~/custom/bots/BotThreadsCard";
import type { ThreadRowActions } from "~/custom/threadRowActions";

type CardProps = ComponentProps<typeof BotThreadsCardView>;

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
    <>
      <span className="flex h-4 shrink-0 items-center pointer-fine:not-group-hover/bot-row:not-focus-within:sr-only">
        <SidebarV2IconButton aria-label="Thread settings">
          <SlidersHorizontalIcon className="size-4" />
        </SidebarV2IconButton>
      </span>
      <BotThreadRowTrailingView
        time={time}
        pinned={pinned}
        actions={actions}
        environmentId={STORY_ENVIRONMENT}
        timestampFormat="locale"
        onAction={noop}
        onSnooze={noop}
      />
    </>
  );
}

const WORKING: CardProps = {
  status: { label: "Working", tone: "working", mark: "working" },
  seed: "sprint-card-story",
  title: "Fix flaky cart hydration test",
  time: "17m",
  pullRequests: [OPEN_CI_PENDING],
  model: NEON,
  folder: "no3ycode",
  statusLine: "I'm looking for where the prompt row is rendered, the part that pads it",
  question: null,
  layout: "simple",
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
    "Needs input",
    {
      ...WORKING,
      status: { label: "Needs input", tone: "input", mark: "dot" },
      title: "Add Apple Pay to the payment step",
      time: "20m",
      pullRequests: [OPEN_CI_PENDING],
      model: OPUS,
      statusLine: null,
      question:
        "Where should the Apple Pay button sit: above the card form, beside the Pay button, or in the cart drawer too?",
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
  component: BotThreadsCardView,
  tags: ["autodocs"],
  parameters: { surface: "sidebar" },
  args: { ...WORKING, trailing: slot(WORKING.time) },
  decorators: [(Story) => <ul className="w-80">{Story()}</ul>],
} satisfies Meta<typeof BotThreadsCardView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

/** A sprint's (and a coordinator's) threads as their panel lists them: status, title and age;
    under the title one muted line, its PR's mark then what it is doing, its state, or its PR's
    checks, else its folder and model. A card that needs input shows its open question (up to two lines), its PR's mark on a
    line below. Hovered, the age gives way to the sidebar row's actions. */
export const States: Story = {
  render: () => (
    <>
      {CARDS.map(([name, card]) => (
        <BotThreadsCardView
          key={name}
          {...card}
          seed={name}
          trailing={card.trailing ?? slot(card.time)}
        />
      ))}
    </>
  ),
};

/** The panel's Detailed cards setting (its section headers' gear): the earlier card, its PR chip
    and model under the title, and what it is doing under the mark's arm. */
export const Detailed: Story = {
  render: () => (
    <>
      {CARDS.map(([name, card]) => (
        <BotThreadsCardView
          key={name}
          {...card}
          layout="detailed"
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
        <BotThreadsCardView
          key={name}
          {...card}
          layout="compact"
          seed={name}
          trailing={card.trailing ?? slot(card.time)}
        />
      ))}
    </>
  ),
};
