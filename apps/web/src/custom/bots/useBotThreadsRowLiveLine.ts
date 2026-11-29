/**
 * A working panel row's live line — see `botThreadsRowStatus.logic.ts`. The row reads a string
 * derived from its thread's detail, so streamed tokens wake it only when the line's words change,
 * and the list above it never. Desktop only: the app already keeps a running thread's detail
 * open (RunningThreadKeepAlive), where a browser would open one stream per working row (owner,
 * 2026-11-28).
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
