/**
 * The sidebar's two profiles — see `.fork/customizations.yaml#fork-sidebar-profiles`. Projects is
 * the sidebar with its Projects section; Threads hides projects and their threads, and puts a tile
 * per folder above the list instead. Only what is listed changes: no thread is touched.
 */
import * as Schema from "effect/Schema";

import { useLocalStorage } from "~/hooks/useLocalStorage";

import { isListedBotWork, listedBotKeys } from "../bots/botWorkRoster";

export type SidebarProfile = "projects" | "threads";

const SIDEBAR_PROFILE_STORAGE_KEY = "t3code:fork:sidebar-profile:v1";
const SidebarProfileSchema = Schema.Literals(["projects", "threads"]);

/** The device's profile; the footer's switch and the sidebar share it. */
export function useSidebarProfile() {
  return useLocalStorage<SidebarProfile, SidebarProfile>(
    SIDEBAR_PROFILE_STORAGE_KEY,
    "projects",
    SidebarProfileSchema,
  );
}

/** Whether a thread belongs to a project the sidebar would list. The Threads profile leaves out
    every one, pinned or not; an archived project's threads list as they do in Projects. */
export function listedProjectWork(
  threads: Parameters<typeof listedBotKeys>[0],
): (thread: Parameters<typeof isListedBotWork>[0]) => boolean {
  const projects = listedBotKeys(threads);
  return (thread) => isListedBotWork(thread, projects);
}
