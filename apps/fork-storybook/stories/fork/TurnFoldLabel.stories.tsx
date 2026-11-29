import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronRightIcon } from "lucide-react";

import { ForkTurnFoldLabel } from "~/custom/ForkTurnFoldLabel";

const meta = {
  title: "Fork/Turn fold label",
  component: ForkTurnFoldLabel,
  tags: ["autodocs"],
  args: {
    summary: { text: "Checking callback cancellation races", duration: "1m 12s" },
    error: null,
  },
  decorators: [
    (Story) => (
      <div className="flex w-[480px] items-center gap-1 text-sm leading-relaxed text-muted-foreground tabular-nums">
        <span className="flex min-w-0 items-center gap-1 px-1">
          {Story()}
          <ChevronRightIcon className="size-3.5 shrink-0" />
        </span>
      </div>
    ),
  ],
} satisfies Meta<typeof ForkTurnFoldLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A Codex turn: the last thought's heading. */
export const ThoughtHeading: Story = {};

/** A Claude or Gemini turn: what it did, with commands named, never shown as written. */
export const Actions: Story = {
  args: { summary: { text: "Changed 3 files, ran tests", duration: "4m 2s" } },
};

/** A long summary cuts off; the time always shows. */
export const Truncated: Story = {
  args: {
    summary: {
      text: "Reviewing the stale status-line mismatch between the composer banner and the sidebar row",
      duration: "38s",
    },
  },
};

/** Deferred work that failed to load keeps its retry hint after the time. */
export const LoadError: Story = {
  args: {
    summary: { text: "Changed 3 files, ran tests", duration: "4m 2s" },
    error: "Couldn't load work. Click to retry.",
  },
};
