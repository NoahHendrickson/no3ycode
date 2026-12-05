/**
 * The compact card preferences — see
 * `.fork/customizations.yaml#sidebar-v2-compact-cards`.
 *
 * Device-local (localStorage) like the grouping switches beside it: a density
 * choice is about the screen in front of you, and a contracts field would put
 * a fork-shaped key in a schema upstream owns. The thread list and the Projects
 * and Coordinators sections each keep their own.
 */
import * as Schema from "effect/Schema";

import { getLocalStorageItem, setLocalStorageItem, useLocalStorage } from "~/hooks/useLocalStorage";

const SIDEBAR_V2_COMPACT_CARDS_STORAGE_KEY = "t3code:fork:sidebar-v2-compact-cards:v1";
const SIDEBAR_V2_LIST_SECTION_COMPACT_CARDS_STORAGE_KEY =
  "t3code:fork:sidebar-v2-list-section-compact-cards:v1";

// The sections once shared the thread list's switch, so they start from its value. Written on the
// first load even when unset, or a later thread-only change would be copied on the next one.
export function seedListSectionCompactCards(): void {
  try {
    if (
      getLocalStorageItem(SIDEBAR_V2_LIST_SECTION_COMPACT_CARDS_STORAGE_KEY, Schema.Boolean) !==
      null
    ) {
      return;
    }
    const shared = getLocalStorageItem(SIDEBAR_V2_COMPACT_CARDS_STORAGE_KEY, Schema.Boolean);
    setLocalStorageItem(
      SIDEBAR_V2_LIST_SECTION_COMPACT_CARDS_STORAGE_KEY,
      shared ?? false,
      Schema.Boolean,
    );
  } catch {
    return;
  }
}
seedListSectionCompactCards();

export function useSidebarV2CompactCards(): [boolean, (value: boolean) => void] {
  return useLocalStorage(SIDEBAR_V2_COMPACT_CARDS_STORAGE_KEY, false, Schema.Boolean);
}

/** The Projects and Coordinators sections' own switch. */
export function useSidebarV2ListSectionCompactCards(): [boolean, (value: boolean) => void] {
  return useLocalStorage(SIDEBAR_V2_LIST_SECTION_COMPACT_CARDS_STORAGE_KEY, false, Schema.Boolean);
}
