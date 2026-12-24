/**
 * Read keys for a sprint's folder — see `.fork/customizations.yaml#fork-sprints`. The sprint and
 * its threads write these files, so a key moves whenever one of the sprint's runs starts or ends
 * (a thread's report wakes it), and with each local save or add.
 */
import { useAtomValue } from "@effect/atom-react";
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { threadRunsRevision } from "@t3tools/client-runtime/fork-thread-runs-revision";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Atom from "effect/reactivity/Atom";

import { environmentThreadDetails } from "~/state/threads";

// A string atom, so the key moves when a run does, never at stream rate.
const revisionAtom = Atom.family((key: string) => {
  const ref = parseScopedThreadKey(key);
  return Atom.make((get): string => {
    const thread = ref === null ? null : get(environmentThreadDetails.quietThreadAtom(ref));
    return thread === null ? "" : threadRunsRevision(thread.projection.runs);
  }).pipe(Atom.withLabel(`fork-sprint-runs-revision:${key}`));
});

/** The key for `revisionedQuery` at local revision `local`. */
export function useSprintReadKey(sprintRef: ScopedThreadRef): (local: number) => string {
  const revision = useAtomValue(revisionAtom(scopedThreadKey(sprintRef)));
  return (local) => `${revision}:${local}`;
}
