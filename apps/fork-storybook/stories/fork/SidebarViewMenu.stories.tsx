import type { Meta, StoryObj } from "@storybook/react-vite";
import { type CSSProperties, useState } from "react";

import { Button } from "~/components/ui/button";
import { Menu, MenuTrigger } from "~/components/ui/menu";
import { MessagesSquareIcon } from "~/custom/icons/lucide-hugeicons";
import type { SidebarProfile } from "~/custom/sidebarProfile/sidebarProfile";
import { SidebarProfileMenuPopup } from "~/custom/sidebarProfile/SidebarProfileMenu";

const MENU_ANCHOR: CSSProperties = { paddingTop: 120, minWidth: 260 };

function ProfileMenu() {
  const [profile, setProfile] = useState<SidebarProfile>("threads");
  return (
    <div style={MENU_ANCHOR}>
      <Menu defaultOpen modal={false}>
        <MenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Sidebar view" />}>
          <MessagesSquareIcon className="size-4" />
        </MenuTrigger>
        <SidebarProfileMenuPopup profile={profile} onProfileChange={setProfile} />
      </Menu>
    </div>
  );
}

const meta = {
  title: "Fork/Sidebar view menu",
  parameters: { surface: "sidebar" },
  render: () => <ProfileMenu />,
} satisfies Meta;

export default meta;

/** The footer menu that picks which profile the sidebar shows. */
export const Playground: StoryObj<typeof meta> = {};
