/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * The footer's sidebar view menu — see `.fork/customizations.yaml#fork-sidebar-profiles`: which
 * profile the sidebar shows.
 */
import { Menu, MenuPopup, MenuRadioGroup, MenuTrigger } from "~/components/ui/menu";
import { SidebarMenuButton, SidebarMenuItem } from "~/components/ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { useForkSidebarMode } from "../chatMode";
import { FolderIcon, MessagesSquareIcon } from "../icons/lucide-hugeicons";
import { SidebarChromeRadioItem } from "../SidebarChromeButton";
import { type SidebarProfile, useSidebarProfile } from "./sidebarProfile";

/** The menu as drawn. It stays open on a pick, so the sidebar shows each one behind it. */
export function SidebarProfileMenuPopup(props: {
  readonly profile: SidebarProfile;
  readonly onProfileChange: (profile: SidebarProfile) => void;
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
    </MenuPopup>
  );
}

/** Directly left of Settings. Hidden in Chat, which lists chats alone in either profile. */
export function SidebarProfileMenu() {
  const [profile, setProfile] = useSidebarProfile();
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
        <SidebarProfileMenuPopup profile={profile} onProfileChange={setProfile} />
      </Menu>
    </SidebarMenuItem>
  );
}
