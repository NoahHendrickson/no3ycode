import type { Meta, StoryObj } from "@storybook/react-vite";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { useState } from "react";

import { BotPanelSearchBar, BotThreadsSearchBar } from "~/custom/bots/BotThreadsPanel";
import { BotPanelFilterMenu, BotThreadsPanelControls } from "~/custom/bots/BotThreadsPanelControls";
import { EMPTY_BOT_THREADS_VIEW, useBotThreadsViewStore } from "~/custom/bots/botThreadsPanelStore";

const STORY_BOT_KEY = "story:sprint";
const PROJECTS = [
  { id: ProjectId.make("no3ycode"), title: "no3ycode" },
  { id: ProjectId.make("marketing-site"), title: "marketing-site" },
];

const meta = {
  title: "Fork/Threads panel controls",
  component: BotThreadsSearchBar,
  tags: ["autodocs"],
  parameters: { surface: "sidebar" },
  args: { listing: { botKey: STORY_BOT_KEY, view: EMPTY_BOT_THREADS_VIEW, projects: PROJECTS } },
  decorators: [(Story) => <div className="w-95">{Story()}</div>],
} satisfies Meta<typeof BotThreadsSearchBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A sprint's or a coordinator's Threads panel search bar, over its list: the search, always open
    across the panel's width, then the filter menu (status groups, and projects when there is a
    choice) and sort. They act on the panel's view, held here as the panel holds it. */
export const SearchBar: Story = {
  render: function Render() {
    const view = useBotThreadsViewStore(
      (state) => state.byBotKey[STORY_BOT_KEY] ?? EMPTY_BOT_THREADS_VIEW,
    );
    return <BotThreadsSearchBar listing={{ botKey: STORY_BOT_KEY, view, projects: PROJECTS }} />;
  },
};

/** The filter and sort menus alone, as the bar ends in them. */
export const FilterAndSort: Story = {
  render: function Render() {
    const view = useBotThreadsViewStore(
      (state) => state.byBotKey[STORY_BOT_KEY] ?? EMPTY_BOT_THREADS_VIEW,
    );
    return (
      <div className="flex justify-end">
        <BotThreadsPanelControls botKey={STORY_BOT_KEY} view={view} projects={PROJECTS} />
      </div>
    );
  },
};

/** The same bar and filter menu on the Pull requests tab, with its own label and groups. */
export const PullRequests: Story = {
  render: function Render() {
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    return (
      <BotPanelSearchBar
        label="Search pull requests"
        testId="story-search"
        query={query}
        onQueryChange={setQuery}
      >
        <BotPanelFilterMenu
          noun="pull requests"
          testId="story-filter"
          filtered={open}
          onClear={() => setOpen(false)}
          groups={[
            {
              label: "Status",
              options: [
                { key: "open", label: "Open", checked: open, onToggle: () => setOpen(!open) },
              ],
            },
          ]}
        />
      </BotPanelSearchBar>
    );
  },
};
