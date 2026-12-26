import type { Meta, StoryObj } from "@storybook/react-vite";
import { BotIcon } from "lucide-react";

import { ThreadDetailsControl } from "~/components/chat/ThreadDetailsControl";
import { LineageRowBody } from "~/custom/LineageRowBody";

const meta = {
  title: "Fork/Lineage row",
  component: LineageRowBody,
  tags: ["autodocs"],
  args: {
    icon: <BotIcon className="size-4 text-muted-foreground" />,
    title: "Generate OG images",
    status: "running",
    statusLabel: "Running",
    elapsed: "2m",
    seed: "story",
  },
  decorators: [
    (Story) => (
      <div className="w-72">
        <ThreadDetailsControl>
          <Story />
        </ThreadDetailsControl>
      </div>
    ),
  ],
} satisfies Meta<typeof LineageRowBody>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Running: Story = {};

/** A queued, waiting or stopped agent has no mark: its word stands in for the time. */
export const Waiting: Story = { args: { status: "waiting", statusLabel: "Waiting" } };

export const Failed: Story = { args: { status: "failed", statusLabel: "Failed" } };

export const Done: Story = { args: { status: "completed", statusLabel: "Done", elapsed: "4m" } };

/** An agent on a linked environment adds where it runs. */
export const Linked: Story = { args: { place: "on Mac Studio" } };
