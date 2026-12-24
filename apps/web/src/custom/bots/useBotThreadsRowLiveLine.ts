/** A working panel row's live line (botThreadsRowStatus.logic), in the desktop app. */
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useAtomValue } from "@effect/atom-react";

import { environmentThreadDetails } from "~/state/threads";

import { botThreadsRowDetailAtom } from "./botThreadsRowDetailAtom";
import { botThreadsRowLiveLine } from "./botThreadsRowStatus.logic";

const liveLineAtom = botThreadsRowDetailAtom("fork-bot-row-live-line", (get, ref) =>
  botThreadsRowLiveLine(get(environmentThreadDetails.visibleTurnItemsAtom(ref))),
);

/** Null unless the thread is working, in the desktop app. */
export function useBotThreadsRowLiveLine(ref: ScopedThreadRef, working: boolean): string | null {
  return useAtomValue(liveLineAtom(ref, working));
}
