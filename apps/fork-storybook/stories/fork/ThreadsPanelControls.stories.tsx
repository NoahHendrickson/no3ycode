import type { Meta, StoryObj } from "@storybook/react-vite";

import { BotThreadsPanelControls } from "~/custom/bots/BotThreadsPanelControls";
import { EMPTY_BOT_THREADS_VIEW, useBotThreadsViewStore } from "~/custom/bots/botThreadsPanelStore";

const STORY_BOT_KEY = "story:sprint";

const meta = {
  title: "Fork/Threads panel controls",
  component: BotThreadsPanelControls,
  tags: ["autodocs"],
  parameters: { surface: "sidebar" },
  args: { botKey: STORY_BOT_KEY, view: EMPTY_BOT_THREADS_VIEW, projects: [] },
} satisfies Meta<typeof BotThreadsPanelControls>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A sprint's or a coordinator's Threads panel header controls: search, the filter menu (status
    groups, and projects when there is a choice) and sort. They act on the panel's view, held here
    as the panel holds it. */
export const Controls: Story = {
  decorators: [(Story) => <div className="flex w-80 items-center justify-end">{Story()}</div>],
  render: function Render() {
    const view = useBotThreadsViewStore(
      (state) => state.byBotKey[STORY_BOT_KEY] ?? EMPTY_BOT_THREADS_VIEW,
    );
    return (
      <BotThreadsPanelControls
        botKey={STORY_BOT_KEY}
        view={view}
        projects={[
          { id: "no3ycode", title: "no3ycode" },
          { id: "marketing-site", title: "marketing-site" },
        ]}
      />
    );
  },
};
