/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * The footer's sidebar view menu — see `.fork/customizations.yaml#fork-sidebar-profiles`: which
 * profile the sidebar shows and, in Threads, how its folder tiles draw.
 */
import {
  Menu,
  MenuItemDetail,
  MenuPopup,
  MenuRadioGroup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuTrigger,
} from "~/components/ui/menu";
import { SidebarMenuButton, SidebarMenuItem } from "~/components/ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { useForkSidebarMode } from "../chatMode";
import { FolderIcon, MessagesSquareIcon } from "../icons/lucide-hugeicons";
import { SidebarChromeRadioItem, SidebarChromeSubTrigger } from "../SidebarChromeButton";
import {
  type FolderTileRows,
  type FolderTileSize,
  useFolderTileRows,
  useFolderTileSize,
} from "./folderTileSettings";
import { type SidebarProfile, useSidebarProfile } from "./sidebarProfile";

const SIZE_LABELS: Record<FolderTileSize, string> = {
  small: "Small",
  medium: "Medium",
  large: "Large",
};
const ROW_LABELS: Record<FolderTileRows, string> = { "1": "1", "2": "2", "3": "3", all: "All" };

/** A setting whose row names the pick and opens the choices beside the menu. */
function PickSubmenu<T extends string>(props: {
  readonly label: string;
  readonly value: T;
  readonly labels: Record<T, string>;
  readonly onValueChange: (value: T) => void;
}) {
  return (
    <MenuSub>
      <SidebarChromeSubTrigger>
        <span className="flex-1">{props.label}</span>
        <MenuItemDetail>{props.labels[props.value]}</MenuItemDetail>
      </SidebarChromeSubTrigger>
      <MenuSubPopup data-fork-solid-popup="">
        <MenuRadioGroup
          aria-label={props.label}
          value={props.value}
          onValueChange={(value) => props.onValueChange(value as T)}
        >
          {(Object.keys(props.labels) as T[]).map((value) => (
            <SidebarChromeRadioItem key={value} value={value} className="h-8 min-h-8">
              {props.labels[value]}
            </SidebarChromeRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuSubPopup>
    </MenuSub>
  );
}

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
    <MenuPopup side="top" align="start" className="min-w-56" data-fork-solid-popup="">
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
          <PickSubmenu
            label="Tile size"
            value={props.tileSize}
            labels={SIZE_LABELS}
            onValueChange={props.onTileSizeChange}
          />
          <PickSubmenu
            label="Tile rows"
            value={props.tileRows}
            labels={ROW_LABELS}
            onValueChange={props.onTileRowsChange}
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
    <SidebarMenuItem data-fork-sidebar-profile-menu="" className="shrink-0">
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
