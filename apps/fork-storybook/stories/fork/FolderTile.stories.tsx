import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { FolderTilesToggle, FolderTileView } from "~/custom/sidebarProfile/FolderTiles";

type TileProps = ComponentProps<typeof FolderTileView>;

const SOURCE = { projectId: "story", revision: "1" };

const svg = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`)}`;

const noop = () => {};

const BASE: TileProps = {
  name: "Checkout",
  tile: {
    version: 1,
    kind: "glyph",
    color: "#2f5bff",
    source: SOURCE,
    image: svg(
      `<path fill="#fff" d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6z"/>`,
    ),
  },
  onClick: noop,
};

const TILES: ReadonlyArray<TileProps> = [
  BASE,
  {
    ...BASE,
    name: "Design system",
    tile: {
      version: 1,
      kind: "art",
      color: "#e0b020",
      source: SOURCE,
      image: svg(
        `<circle cx="8" cy="8" r="6" fill="#e5484d"/><circle cx="16" cy="8" r="6" fill="#30a46c"/><circle cx="12" cy="16" r="6" fill="#3e63dd"/>`,
      ),
    },
  },
  { ...BASE, name: "Release notes", tile: { kind: "monogram", color: "#6a7fd8" } },
];

const meta = {
  title: "Fork/Folder tile",
  component: FolderTileView,
  parameters: { surface: "sidebar" },
  args: BASE,
} satisfies Meta<typeof FolderTileView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: (args) => (
    <div className="flex w-14">
      <FolderTileView {...args} />
    </div>
  ),
};

/** A row of the Threads profile's tiles: a glyph, artwork, initials, then More. */
export const Row: Story = {
  render: () => (
    <div className="grid w-60 grid-cols-4 gap-1.5">
      {TILES.map((tile) => (
        <FolderTileView key={tile.name} {...tile} />
      ))}
      <FolderTilesToggle expanded={false} onClick={noop} />
    </div>
  ),
};
