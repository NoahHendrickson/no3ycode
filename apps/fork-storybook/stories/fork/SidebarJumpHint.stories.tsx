import type { Meta, StoryObj } from "@storybook/react-vite";

import { SidebarV2JumpHint, SidebarV2JumpHintColumn } from "~/custom/sidebarV2JumpHint";

import { Stack } from "../Specimen.tsx";

const meta = {
  title: "Fork/Sidebar jump hint",
  component: SidebarV2JumpHint,
  tags: ["autodocs"],
  parameters: { surface: "sidebar" },
  args: { label: "⌘1" },
} satisfies Meta<typeof SidebarV2JumpHint>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The shortcut that opens a thread, shown on its row while the modifier is held. */
export const Playground: Story = {};

/** A thread card's column: a Mac label fits the status mark's room, a longer one widens it. */
export const Column: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <Stack gap={3}>
      {["⌘1", "Ctrl+1"].map((label) => (
        <div key={label} className="flex w-60 items-center text-sidebar-title">
          <span className="min-w-0 flex-1 truncate">Fix the sidebar shortcut hints</span>
          <SidebarV2JumpHintColumn label={label} />
        </div>
      ))}
    </Stack>
  ),
};
