/**
 * The sprint and coordinator Threads panels' card layout — see
 * `.fork/customizations.yaml#fork-bot-work-threads`. Their own keys, apart from the sidebar's
 * (sidebarV2CompactCards): one panel's density does not move the other list.
 */
import * as Schema from "effect/Schema";

import { useLocalStorage } from "~/hooks/useLocalStorage";

export const BOT_THREADS_COMPACT_CARDS_STORAGE_KEY = "t3code:fork:bot-threads-compact-cards:v1";

export const BOT_THREADS_DETAILED_CARDS_STORAGE_KEY = "t3code:fork:bot-threads-detailed-cards:v1";

/** compact: the title line alone; simple: one muted line under it; detailed: the earlier card,
    its PR chips and model under the title and its status line on an arm. */
export type BotThreadsCardLayout = "compact" | "simple" | "detailed";

/** One layout over two saved flags, so the shipped Compact cards setting keeps working. */
export function useBotThreadsCardLayout(): [
  BotThreadsCardLayout,
  (layout: BotThreadsCardLayout) => void,
] {
  const [compact, setCompact] = useLocalStorage(
    BOT_THREADS_COMPACT_CARDS_STORAGE_KEY,
    false,
    Schema.Boolean,
  );
  const [detailed, setDetailed] = useLocalStorage(
    BOT_THREADS_DETAILED_CARDS_STORAGE_KEY,
    false,
    Schema.Boolean,
  );
  const layout = compact ? "compact" : detailed ? "detailed" : "simple";
  return [
    layout,
    (next) => {
      setCompact(next === "compact");
      setDetailed(next === "detailed");
    },
  ];
}
