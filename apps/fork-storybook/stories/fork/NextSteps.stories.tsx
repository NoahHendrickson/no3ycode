import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ForkNextSteps } from "@t3tools/contracts";
import { type ComponentProps, useState } from "react";

import { ForkNextStepsCardView } from "~/custom/nextSteps/ForkNextStepsCardView";

import { Row, Stack } from "../Specimen.tsx";

const STEPS: ForkNextSteps = [
  {
    label: "Start a thread to fix the test",
    button: "Start fix",
    detail: "Fixes ChatView on custom. #673 then merges on its own.",
  },
  {
    label: "Merge #673 anyway",
    button: "Merge",
    detail: "Skips the failing check.",
    risky: true,
  },
  { label: "Leave it for now", button: "Wait" },
];

function Card(props: Partial<ComponentProps<typeof ForkNextStepsCardView>>) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="w-2xl max-w-full">
      <ForkNextStepsCardView
        steps={STEPS}
        picked={picked === null ? undefined : { index: picked, sent: true }}
        disabled={false}
        onPick={setPicked}
        {...props}
      />
    </div>
  );
}

const meta = {
  title: "Fork/Next steps",
  component: ForkNextStepsCardView,
  parameters: { surface: "timeline" },
  args: { steps: STEPS, picked: undefined, disabled: false, onPick: () => {} },
} satisfies Meta<typeof ForkNextStepsCardView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const States: Story = {
  render: () => (
    <Stack>
      <Row label="Open">
        <Card />
      </Row>
      <Row label="Confirming a risky step">
        <Card defaultConfirming={1} />
      </Row>
      <Row label="Sent">
        <Card picked={{ index: 0, sent: true }} />
      </Row>
    </Stack>
  ),
};
