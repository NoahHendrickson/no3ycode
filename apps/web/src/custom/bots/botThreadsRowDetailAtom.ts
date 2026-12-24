/**
 * A panel row's words from its thread's detail (its live line, its open question): a derived
 * string, so a streamed token wakes only its row, and only when the words change. Desktop only:
 * the app already streams running threads' detail (RunningThreadKeepAlive); a browser would open
 * one detail stream per row.
 */
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Atom from "effect/reactivity/Atom";

import { isElectron } from "~/env";

export function botThreadsRowDetailAtom(
  label: string,
  read: (get: Atom.AtomContext, ref: ScopedThreadRef) => string | null,
): (ref: ScopedThreadRef, wanted: boolean) => Atom.Atom<string | null> {
  const none = Atom.make<string | null>(null).pipe(Atom.withLabel(`${label}:none`));
  const family = Atom.family((key: string) => {
    const ref = parseScopedThreadKey(key);
    // Keys come only from scopedThreadKey below.
    if (ref === null) throw new Error(`Not a scoped thread key: ${key}`);
    return Atom.make((get) => read(get, ref)).pipe(
      Atom.setIdleTTL(0),
      Atom.withLabel(`${label}:${key}`),
    );
  });
  return (ref, wanted) => (wanted && isElectron ? family(scopedThreadKey(ref)) : none);
}
