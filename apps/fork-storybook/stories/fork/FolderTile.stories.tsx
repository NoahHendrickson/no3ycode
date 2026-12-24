import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ComponentProps, type CSSProperties, type ReactNode, useState } from "react";

import { Button } from "~/components/ui/button";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { Menu, MenuTrigger } from "~/components/ui/menu";
import { MessagesSquareIcon } from "~/custom/icons/lucide-hugeicons";
import { FolderTilesToggle, FolderTileView } from "~/custom/sidebarProfile/FolderTiles";
import { FOLDER_TILES } from "~/custom/sidebarProfile/folderTiles.logic";
import type { FolderTileRows, FolderTileSize } from "~/custom/sidebarProfile/folderTileSettings";
import type { SidebarProfile } from "~/custom/sidebarProfile/sidebarProfile";
import { SidebarProfileMenuPopup } from "~/custom/sidebarProfile/SidebarProfileMenu";
import { SprintTileMark } from "~/custom/sprints/SprintTile";

const SOURCE = { projectId: "story", revision: "1" };

const svg = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`)}`;

const noop = () => {};

const drawn =
  (monogram: string, tile: ComponentProps<typeof SprintTileMark>["tile"]) => (size: number) => (
    <SprintTileMark tile={tile} monogram={monogram} size={size} />
  );

const checkout = drawn("CT", {
  version: 1,
  kind: "glyph",
  color: "#2f5bff",
  source: SOURCE,
  image: svg(
    `<path fill="#fff" d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6z"/>`,
  ),
});

const TILES: ReadonlyArray<{
  readonly name: string;
  readonly mark: (size: number) => ReactNode;
}> = [
  { name: "Checkout", mark: checkout },
  {
    name: "Design system",
    mark: drawn("DS", {
      version: 1,
      kind: "art",
      color: "#e0b020",
      fill: "#3f3f46",
      source: SOURCE,
      image: svg(
        `<circle cx="8" cy="8" r="6" fill="#e5484d"/><circle cx="16" cy="8" r="6" fill="#30a46c"/><circle cx="12" cy="16" r="6" fill="#3e63dd"/>`,
      ),
    }),
  },
  { name: "Release notes", mark: drawn("RN", { kind: "monogram", color: "#6a7fd8" }) },
  {
    name: "Rockets",
    mark: (size) => (
      <span className="flex" style={{ width: size, height: size }}>
        <ProjectFavicon
          className="size-full"
          project={{
            environmentId: EnvironmentId.make("story"),
            workspaceRoot: "/rockets",
            title: "Rockets",
            faviconPath: null,
            projectIcon: { kind: "lucide", name: "rocket", color: "orange" },
          }}
        />
      </span>
    ),
  },
];

function Tile(props: { readonly tile: (typeof TILES)[number]; readonly size: FolderTileSize }) {
  return (
    <FolderTileView
      name={props.tile.name}
      size={props.size}
      mark={props.tile.mark(FOLDER_TILES[props.size].mark)}
      onClick={noop}
    />
  );
}

const meta = {
  title: "Fork/Folder tile",
  component: FolderTileView,
  parameters: { surface: "sidebar" },
  args: {
    name: "Checkout",
    size: "medium",
    mark: checkout(FOLDER_TILES.medium.mark),
    onClick: noop,
  },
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

/** A row of the Threads profile's tiles: a glyph, artwork on a picked colour,
    initials, a picked icon, then More. */
export const Row: Story = {
  render: () => (
    <div className="grid w-72 grid-cols-5 gap-1.5">
      {TILES.map((tile) => (
        <Tile key={tile.name} tile={tile} size="medium" />
      ))}
      <FolderTilesToggle size="medium" expanded={false} onClick={noop} />
    </div>
  ),
};

/** Small, medium and large, each at its own number across. */
export const Sizes: Story = {
  render: () => (
    <div className="flex w-60 flex-col gap-6">
      {(
        [
          ["small", "grid-cols-5"],
          ["medium", "grid-cols-4"],
          ["large", "grid-cols-3"],
        ] as const
      ).map(([size, columns]) => (
        <div key={size} className={`grid gap-1.5 ${columns}`}>
          {TILES.slice(0, 2).map((tile) => (
            <Tile key={tile.name} tile={tile} size={size} />
          ))}
          <FolderTilesToggle size={size} expanded={false} onClick={noop} />
        </div>
      ))}
    </div>
  ),
};

const MENU_ANCHOR: CSSProperties = { paddingTop: 200, minWidth: 260 };

function ProfileMenu() {
  const [profile, setProfile] = useState<SidebarProfile>("threads");
  const [size, setSize] = useState<FolderTileSize>("medium");
  const [rows, setRows] = useState<FolderTileRows>("2");
  return (
    <div style={MENU_ANCHOR}>
      <Menu defaultOpen modal={false}>
        <MenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Sidebar view" />}>
          <MessagesSquareIcon className="size-4" />
        </MenuTrigger>
        <SidebarProfileMenuPopup
          profile={profile}
          onProfileChange={setProfile}
          tileSize={size}
          onTileSizeChange={setSize}
          tileRows={rows}
          onTileRowsChange={setRows}
        />
      </Menu>
    </div>
  );
}

/** The footer menu that picks the view and, in Threads, how its tiles draw. */
export const ViewMenu: Story = {
  name: "View menu",
  render: () => <ProfileMenu />,
};
