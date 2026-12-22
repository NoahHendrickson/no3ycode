/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * The footer's sidebar view menu — see `.fork/customizations.yaml#fork-sidebar-profiles`: which
 * profile the sidebar shows and, in Threads, how its folder tiles draw.
 */
import { Menu, MenuPopup, MenuRadioGroup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { SidebarMenuButton, SidebarMenuItem } from "~/components/ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { useForkSidebarMode } from "../chatMode";
import { FolderIcon, MessagesSquareIcon } from "../icons/lucide-hugeicons";
import { OptionTabsRow } from "../OptionTabsRow";
import { SidebarChromeRadioItem } from "../SidebarChromeButton";
import { TileSizeMenuRow } from "../sprints/ProjectTileSizeMenuRow";
import {
  type FolderTileRows,
  type FolderTileSize,
  useFolderTileRows,
  useFolderTileSize,
} from "./folderTileSettings";
import { type SidebarProfile, useSidebarProfile } from "./sidebarProfile";

const ROW_OPTIONS = [
  { value: "1", label: "One row", short: "1" },
  { value: "2", label: "Two rows", short: "2" },
  { value: "3", label: "Three rows", short: "3" },
  { value: "all", label: "Every folder", short: "All" },
] as const satisfies ReadonlyArray<{ value: FolderTileRows; label: string; short: string }>;

/** The menu as drawn. It stays open on a pick, so the sidebar shows each one behind it. */
export function SidebarProfileMenuPopup(props: {
  readonly profile: SidebarProfile;
  readonly onProfileChange: (profile: SidebarProfile) => void;
  readonly tileSize: FolderTileSize;
  readonly onTileSizeChange: (size: FolderTileSize) => void;
  readonly tileRows: FolderTileRows;
  readonly onTileRowsChange: (rows: FolderTileRows) => void;
}) {
  return (
    <MenuPopup side="top" align="start" className="min-w-56">
      <MenuRadioGroup
        aria-label="Sidebar view"
        value={props.profile}
        onValueChange={(value) => props.onProfileChange(value as SidebarProfile)}
      >
        <SidebarChromeRadioItem value="projects" className="h-8 min-h-8">
          Projects and threads
        </SidebarChromeRadioItem>
        <SidebarChromeRadioItem value="threads" className="h-8 min-h-8">
          Threads only
        </SidebarChromeRadioItem>
      </MenuRadioGroup>
      {props.profile === "threads" ? (
        <>
          <MenuSeparator className="-mx-1" />
          <TileSizeMenuRow
            size={props.tileSize}
            onSizeChange={props.onTileSizeChange}
            testId="sidebar-folder-tile-size"
          />
          <OptionTabsRow
            label="Tile rows"
            value={props.tileRows}
            onValueChange={props.onTileRowsChange}
            options={ROW_OPTIONS}
            testId="sidebar-folder-tile-rows"
          />
        </>
      ) : null}
    </MenuPopup>
  );
}

/** Directly left of Settings. Hidden in Chat, which lists chats alone in either profile. */
export function SidebarProfileMenu() {
  const [profile, setProfile] = useSidebarProfile();
  const [tileSize, setTileSize] = useFolderTileSize();
  const [tileRows, setTileRows] = useFolderTileRows();
  const [mode] = useForkSidebarMode();
  if (mode === "chat") return null;
  return (
    <SidebarMenuItem className="shrink-0">
      <Menu>
        <Tooltip>
          <TooltipTrigger
            render={
              <MenuTrigger render={<SidebarMenuButton size="icon" aria-label="Sidebar view" />} />
            }
          >
            {profile === "projects" ? <FolderIcon /> : <MessagesSquareIcon />}
          </TooltipTrigger>
          <TooltipPopup side="top">Sidebar view</TooltipPopup>
        </Tooltip>
        <SidebarProfileMenuPopup
          profile={profile}
          onProfileChange={setProfile}
          tileSize={tileSize}
          onTileSizeChange={setTileSize}
          tileRows={tileRows}
          onTileRowsChange={setTileRows}
        />
      </Menu>
    </SidebarMenuItem>
  );
}
