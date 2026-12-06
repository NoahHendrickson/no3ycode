import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { SidebarV2ThreadCardSubtitle } from "~/custom/SidebarV2ThreadCardSubtitle";

import { Row, Stack } from "../Specimen.tsx";

type SubtitleProps = ComponentProps<typeof SidebarV2ThreadCardSubtitle>;

const BASE: SubtitleProps = {
  projectTitle: "no3ycode",
  projectTitleHidden: false,
  modelLabel: "Opus 5.5",
};

/** A Threads list card's second line, at the sidebar's width. */
function Line(props: SubtitleProps) {
  return (
    <div className="w-[264px]">
      <SidebarV2ThreadCardSubtitle {...props} />
    </div>
  );
}

const meta = {
  title: "Fork/Thread card subtitle",
  component: Line,
  tags: ["autodocs"],
  parameters: { surface: "sidebar" },
  args: BASE,
} satisfies Meta<typeof Line>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The folder, then the model after it. */
export const Playground: Story = {};

/** Under a folder header the model leads; without a model the folder stands alone. */
export const States: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <Stack gap={3}>
      <Row label="Folder + model">
        <Line {...BASE} />
      </Row>
      <Row label="Under a header">
        <Line {...BASE} projectTitleHidden />
      </Row>
      <Row label="No model">
        <Line {...BASE} modelLabel={null} />
      </Row>
      <Row label="Long names">
        <Line
          {...BASE}
          projectTitle="a-very-long-folder-name-that-truncates"
          modelLabel="Claude Opus 5.5 (1M context)"
        />
      </Row>
    </Stack>
  ),
};
