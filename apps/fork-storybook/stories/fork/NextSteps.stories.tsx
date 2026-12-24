import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ForkNextSteps } from "@t3tools/contracts/orchestrationV2";
import { type ComponentProps, useState } from "react";

import { ForkNextStepsCardView } from "~/custom/nextSteps/ForkNextStepsCardView";
import {
  FORK_WAITING_STEPS_CLASS,
  ForkWaitingCardView,
  ForkWaitingChipView,
  ForkWaitingSectionView,
} from "~/custom/nextSteps/ForkWaitingView";

import { Row, Stack } from "../Specimen.tsx";
import { StoryComposer } from "../StoryComposer.tsx";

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
        onDismiss={() => {}}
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

const noop = () => {};

function WaitingSection(props: Partial<ComponentProps<typeof ForkWaitingSectionView>>) {
  return (
    <ForkWaitingSectionView title="Still open from 14:21" onDismiss={noop} {...props}>
      <ForkNextStepsCardView
        steps={STEPS}
        picked={undefined}
        disabled={false}
        onPick={noop}
        className={FORK_WAITING_STEPS_CLASS}
      />
    </ForkWaitingSectionView>
  );
}

/** Steps left unanswered once the chat moved on: a chip above the composer, which opens them. Its
    chevron folds them back, the x puts them away, and several sit under a count. */
export const StillOpen: Story = {
  render: () => (
    <div className="flex w-2xl max-w-full flex-col gap-10">
      <StoryComposer
        prompt="Ask anything"
        statusChips={<ForkWaitingChipView label="Pick next step" onOpen={noop} />}
      />
      <StoryComposer
        prompt="Ask anything"
        banners={
          <ForkWaitingCardView several={null}>
            <WaitingSection onMinimize={noop} />
          </ForkWaitingCardView>
        }
      />
      <StoryComposer
        prompt="Ask anything"
        banners={
          <ForkWaitingCardView several={{ label: "2 waiting", onMinimize: noop }}>
            <WaitingSection />
            <WaitingSection title="Show merged PRs in the PRs tab" onOpenThread={noop} />
          </ForkWaitingCardView>
        }
      />
    </div>
  ),
};
