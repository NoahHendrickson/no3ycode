/**
 * The sprint and coordinator Threads panels' compact card preference — see
 * `.fork/customizations.yaml#fork-bot-work-threads`. Its own key, apart from the sidebar's
 * (sidebarV2CompactCards): one panel's density does not move the other list.
 */
import * as Schema from "effect/Schema";

import { useLocalStorage } from "~/hooks/useLocalStorage";

export const BOT_THREADS_COMPACT_CARDS_STORAGE_KEY = "t3code:fork:bot-threads-compact-cards:v1";

export function useBotThreadsCompactCards(): [boolean, (value: boolean) => void] {
  return useLocalStorage(BOT_THREADS_COMPACT_CARDS_STORAGE_KEY, false, Schema.Boolean);
}
