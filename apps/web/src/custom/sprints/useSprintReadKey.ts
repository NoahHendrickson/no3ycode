/**
 * Read keys for a sprint's folder — see `.fork/customizations.yaml#fork-sprints`. The sprint and
 * its threads write these files, so a key moves whenever one of the sprint's runs starts or ends
 * (a thread's report wakes it), and with each local save or add.
 */
import { useAtomValue } from "@effect/atom-react";
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { OrchestrationV2Run, ScopedThreadRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { environmentThreadDetails } from "~/state/threads";

const SETTLED_RUN: ReadonlySet<string> = new Set([
  "completed",
  "interrupted",
  "failed",
  "cancelled",
  "rolled_back",
]);

/** Changes whenever one of the runs starts or settles, any run, not only the latest. Counts
    suffice because a run's status only moves forward. */
function sprintRunsRevision(runs: ReadonlyArray<Pick<OrchestrationV2Run, "status">>): string {
  const settled = runs.filter((run) => SETTLED_RUN.has(run.status)).length;
  const begun = runs.filter((run) => run.status !== "preparing" && run.status !== "queued").length;
  return `${runs.length}:${begun}:${settled}:${runs.at(-1)?.status ?? "none"}`;
}

// A string atom, so the key moves when a run does, never at stream rate.
const revisionAtom = Atom.family((key: string) => {
  const ref = parseScopedThreadKey(key);
  return Atom.make((get): string => {
    const thread = ref === null ? null : get(environmentThreadDetails.quietThreadAtom(ref));
    return thread === null ? "" : sprintRunsRevision(thread.projection.runs);
  }).pipe(Atom.withLabel(`fork-sprint-runs-revision:${key}`));
});

/** The key for `revisionedQuery` at local revision `local`. */
export function useSprintReadKey(sprintRef: ScopedThreadRef): (local: number) => string {
  const revision = useAtomValue(revisionAtom(scopedThreadKey(sprintRef)));
  return (local) => `${revision}:${local}`;
}
