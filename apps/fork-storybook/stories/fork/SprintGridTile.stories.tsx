import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { Menu, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Button } from "~/components/ui/button";
import { SettingsIcon } from "~/custom/icons/lucide-hugeicons";
import { ProjectTileSizeMenuRow } from "~/custom/sprints/ProjectTileSizeMenuRow";
import { SprintGridTileView } from "~/custom/sprints/SidebarV2SprintsGrid";

import { POPUP_ANCHOR } from "../Specimen.tsx";

type TileProps = ComponentProps<typeof SprintGridTileView>;

const SOURCE = { projectId: "story", revision: "1" };

const svg = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`)}`;

const STAR: TileProps["tile"] = {
  version: 1,
  kind: "glyph",
  color: "#2f5bff",
  source: SOURCE,
  image: svg(
    `<path fill="#fff" d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6z"/>`,
  ),
};

const DOTS: TileProps["tile"] = {
  version: 1,
  kind: "art",
  color: "#e0b020",
  source: SOURCE,
  image: svg(
    `<circle cx="8" cy="8" r="6" fill="#e5484d"/><circle cx="16" cy="8" r="6" fill="#30a46c"/><circle cx="12" cy="16" r="6" fill="#3e63dd"/>`,
  ),
};

const noop = () => {};

const BASE: TileProps = {
  size: "medium",
  tile: STAR,
  title: "Checkout v2",
  indicator: null,
  statusText: null,
  current: false,
  selected: false,
  seed: "sprint-grid-story",
  onClick: noop,
  onContextMenu: noop,
};

/** Every corner indicator, then idle (dimmed), a selected project and the open one. */
const TILES: ReadonlyArray<TileProps> = [
  {
    ...BASE,
    indicator: { kind: "pill", text: "3", tone: "approval" },
    statusText: "3 threads need you",
  },
  {
    ...BASE,
    tile: DOTS,
    title: "Design system",
    indicator: { kind: "mark", mark: { label: "Working", mark: "working" } },
    statusText: "Working",
  },
  {
    ...BASE,
    tile: { kind: "monogram", color: "#6a7fd8" },
    title: "Release notes",
    indicator: { kind: "pill", text: "!", tone: "failed" },
    statusText: "A thread failed",
  },
  {
    ...BASE,
    title: "Docs refresh",
    indicator: { kind: "mark", mark: { label: "Done", mark: "dot", tone: "done" } },
    statusText: "Done",
  },
  { ...BASE, tile: DOTS, title: "Marketing site" },
  { ...BASE, tile: { kind: "monogram", color: "#c25e7a" }, title: "Pixel lab" },
  { ...BASE, tile: DOTS, title: "Billing", selected: true },
  { ...BASE, title: "Onboarding guide", current: true },
];

const meta = {
  title: "Fork/Sprint grid tile",
  component: SprintGridTileView,
  parameters: { surface: "sidebar" },
  args: BASE,
} satisfies Meta<typeof SprintGridTileView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: (args) => (
    <ul className="grid w-60 list-none grid-cols-4 gap-0.5 p-0">
      <li className="flex min-w-0">
        <SprintGridTileView {...args} />
      </li>
    </ul>
  ),
};

/** The picked tile size: the art grows, the corner indicators and four across stay. */
export const Sizes: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      {(["small", "medium", "large"] as const).map((size) => (
        <ul key={size} className="grid w-60 list-none grid-cols-4 gap-0.5 p-0">
          {TILES.slice(0, 4).map((tile) => (
            <li key={tile.title} className="flex min-w-0">
              <SprintGridTileView {...tile} size={size} />
            </li>
          ))}
        </ul>
      ))}
    </div>
  ),
};

/** The Projects menu row that picks the size. */
export const SizeMenuRow: Story = {
  name: "Size menu row",
  render: () => (
    <div style={POPUP_ANCHOR}>
      <Menu defaultOpen modal={false}>
        <MenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="View settings" />}>
          <SettingsIcon className="size-4" />
        </MenuTrigger>
        <MenuPopup align="start" className="min-w-56">
          <ProjectTileSizeMenuRow />
        </MenuPopup>
      </Menu>
    </div>
  ),
};

/** The Projects grid at the sidebar's default width: four across. */
export const States: Story = {
  render: () => (
    <ul className="grid w-60 list-none grid-cols-4 gap-0.5 p-0">
      {TILES.map((tile) => (
        <li key={tile.title} className="flex min-w-0">
          <SprintGridTileView {...tile} />
        </li>
      ))}
    </ul>
  ),
};
