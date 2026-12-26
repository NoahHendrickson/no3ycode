import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type {
  ServerProviderUsageWindow,
  UsageLimitSourceSnapshots,
} from "@t3tools/contracts/providerUsageLimits";
import { UsageLimitSourceId } from "@t3tools/contracts/usageLimitSourceId";
import { userEvent, within } from "storybook/test";

import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import {
  THREAD_DETAILS_METER_GRID_CLASS,
  ThreadDetailsContext,
  ThreadDetailsUsage,
  UsageRow,
} from "~/components/chat/ThreadDetailsUsage";
import { ThreadDetailsMeter } from "~/custom/ThreadDetailsMeter";

import { Row, Stack } from "../Specimen.tsx";

const meta = {
  title: "Fork/Thread details meter",
  component: ThreadDetailsMeter,
  tags: ["autodocs"],
  args: { fill: 62, tone: null, tick: 40, muted: false },
  argTypes: {
    fill: { control: { type: "range", min: 0, max: 100 } },
    tick: { control: { type: "range", min: 0, max: 100 } },
  },
} satisfies Meta<typeof ThreadDetailsMeter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
};

/** Limits draw the strong fill, context and machine load the muted one; a tone replaces either.
    The mark sits in a gap, so it reads on the track and on the fill alike. */
export const States: Story = {
  render: () => (
    <Stack gap={3}>
      {(
        [
          ["Strong", { fill: 62, tone: null }],
          ["Muted", { fill: 62, tone: null, muted: true }],
          ["Warning", { fill: 18, tone: "warning" }],
          ["Error", { fill: 6, tone: "error" }],
          ["Behind mark", { fill: 30, tone: null, tick: 60 }],
          ["Past mark", { fill: 85, tone: null, tick: 20 }],
          ["Full", { fill: 100, tone: null, tick: 40 }],
          ["Empty", { fill: 0, tone: null, tick: 40 }],
        ] as const
      ).map(([label, props]) => (
        <Row key={label} label={label}>
          <span className="w-32">
            <ThreadDetailsMeter {...props} />
          </span>
        </Row>
      ))}
    </Stack>
  ),
};

const INSTANCE = ProviderInstanceId.make("story");
const CHECKED_AT = "2026-12-26T09:00:00.000Z";
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

const limit = (
  id: string,
  kind: ServerProviderUsageWindow["kind"],
  label: string,
  usedPercent: number,
  hours: number,
  hoursLeft: number,
): ServerProviderUsageWindow => ({
  id,
  kind,
  label,
  usedPercent,
  windowDurationMins: hours * 60,
  resetsAt: hoursFromNow(hoursLeft),
});

const sources = (used: readonly [number, number, number]): UsageLimitSourceSnapshots => [
  {
    id: UsageLimitSourceId.make("story"),
    kind: "http",
    label: "Story",
    checkedAt: CHECKED_AT,
    accounts: [],
    quotaAccounts: [
      {
        id: "claude",
        label: "Claude",
        providerInstanceId: INSTANCE,
        windows: [
          limit("five_hour", "session", "Session", used[0], 5, 1.6),
          limit("seven_day", "weekly", "Weekly", used[1], 168, 14),
          limit("seven_day_fable", "weekly", "Fable", used[2], 168, 14),
        ],
      },
    ],
  },
];

function Details({
  used,
  context = 16.6,
}: {
  /** Session, weekly and Fable, as the provider reports them. */
  used: readonly [number, number, number];
  context?: number;
}) {
  return (
    <div className="w-72 border-x border-border/65">
      <ThreadDetailsUsage
        environmentId={EnvironmentId.make("story")}
        providerInstanceId={INSTANCE}
        model={null}
        sources={sources(used)}
        cwd={null}
      />
      <ThreadDetailsContext
        usage={
          {
            usedTokens: context * 10_000,
            maxTokens: 1_000_000,
            usedPercentage: context,
            autoCompactThreshold: 800_000,
          } as never
        }
      />
      <ThreadDetailsSection headingId="load" title="Machine load" showHeading={false}>
        <div className={THREAD_DETAILS_METER_GRID_CLASS}>
          <UsageRow label="CPU" fill={25} tone={null} muted value="25%" tooltip="12 CPUs" />
          <UsageRow
            label="Memory"
            fill={44}
            tone={null}
            muted
            value="21.3 GB / 48.0 GB"
            tooltip="26.7 GB available"
          />
          <UsageRow
            label="Disk"
            fill={56}
            tone={null}
            muted
            value="515 GB / 926 GB"
            tooltip="411 GB free"
          />
        </div>
      </ThreadDetailsSection>
    </div>
  );
}

const expandLimits: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await canvas.findAllByRole("button");
  // Panels of one instance share the saved fold, so opening one may open the rest.
  for (const trigger of canvas.getAllByRole("button")) {
    if (trigger.ariaExpanded === "false") await userEvent.click(trigger);
  }
};

/** The three sections that draw meters, stacked as the details panel stacks them. */
export const Panel: Story = {
  parameters: { controls: { disable: true }, router: "/" },
  render: () => <Details used={[0, 15, 0]} />,
  play: expandLimits,
};

/** A limit warns at 20% left, or sooner when it is being spent faster than its window passes
    (the arrow), and turns red at 10%. Context keeps its colour however full it is. */
export const LimitLevels: Story = {
  parameters: { controls: { disable: true }, router: "/" },
  render: () => (
    <div className="flex flex-wrap justify-center gap-8">
      {(
        [
          ["Plenty left", [4, 10, 2], 6],
          ["About half", [45, 52, 38], 48],
          ["Getting low", [72, 83, 64], 83],
          ["Almost out", [96, 92, 100], 94],
        ] as const
      ).map(([label, used, context]) => (
        <div key={label} className="flex flex-col gap-3">
          <span className="px-4.5 text-xs text-muted-foreground">{label}</span>
          <Details used={used} context={context} />
        </div>
      ))}
    </div>
  ),
  play: expandLimits,
};
