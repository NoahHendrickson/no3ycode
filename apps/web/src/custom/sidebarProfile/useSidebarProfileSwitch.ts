/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import { useForkSidebarMode } from "../chatMode";
import { FolderIcon, MessagesSquareIcon } from "../icons/lucide-hugeicons";
import { useSidebarProfile } from "./sidebarProfile";

/** The footer's profile switch, showing the profile a click leads to. Null in Chat, which lists
    chats alone in either profile. */
export function useSidebarProfileSwitch() {
  const [profile, setProfile] = useSidebarProfile();
  const [mode] = useForkSidebarMode();
  if (mode === "chat") return null;
  return profile === "projects"
    ? { Icon: MessagesSquareIcon, label: "Show threads only", onClick: () => setProfile("threads") }
    : { Icon: FolderIcon, label: "Show projects", onClick: () => setProfile("projects") };
}
