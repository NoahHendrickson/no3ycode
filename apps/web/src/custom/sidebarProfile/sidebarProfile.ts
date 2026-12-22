/**
 * The sidebar's two profiles — see `.fork/customizations.yaml#fork-sidebar-profiles`. Projects is
 * the sidebar with its Projects section; Threads hides projects and their threads, and puts a tile
 * per folder above the list instead. Only what is listed changes: no thread is touched.
 */
import * as Schema from "effect/Schema";

import { useLocalStorage } from "~/hooks/useLocalStorage";

export type SidebarProfile = "projects" | "threads";

const SIDEBAR_PROFILE_STORAGE_KEY = "t3code:fork:sidebar-profile:v1";
const SidebarProfileSchema = Schema.Literals(["projects", "threads"]);

/** The device's profile; the footer's menu and the sidebar share it. */
export function useSidebarProfile() {
  return useLocalStorage<SidebarProfile, SidebarProfile>(
    SIDEBAR_PROFILE_STORAGE_KEY,
    "projects",
    SidebarProfileSchema,
  );
}
