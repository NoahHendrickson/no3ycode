/**
 * A working panel row's live line (botThreadsRowStatus.logic): a derived string, so a streamed
 * token wakes only its row, and only when the words change. Desktop only: the app already streams
 * running threads' detail (RunningThreadKeepAlive); a browser would open one stream per row.
 */
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";

import { isElectron } from "~/env";
import { environmentThreadDetails } from "~/state/threads";

import { botThreadsRowLiveLine } from "./botThreadsRowStatus.logic";

const NO_LINE_ATOM = Atom.make<string | null>(null).pipe(
  Atom.withLabel("fork-bot-row-live-line:none"),
);

const liveLineAtomFamily = Atom.family((key: string) => {
  const ref = parseScopedThreadKey(key);
  // Keys come only from scopedThreadKey below.
  if (ref === null) throw new Error(`Not a scoped thread key: ${key}`);
  return Atom.make((get) =>
    botThreadsRowLiveLine(get(environmentThreadDetails.visibleTurnItemsAtom(ref))),
  ).pipe(Atom.setIdleTTL(0), Atom.withLabel(`fork-bot-row-live-line:${key}`));
});

/** Null unless the thread is working, in the desktop app. */
export function useBotThreadsRowLiveLine(ref: ScopedThreadRef, working: boolean): string | null {
  return useAtomValue(
    working && isElectron ? liveLineAtomFamily(scopedThreadKey(ref)) : NO_LINE_ATOM,
  );
}
