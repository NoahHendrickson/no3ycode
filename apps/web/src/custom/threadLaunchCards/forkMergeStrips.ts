/**
 * Which threads of a reply's row list have merged their own PR, read live — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Those rows give way to one merge strip.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadRowMergedPullRequest } from "@t3tools/client-runtime/fork-thread-row-live-state";
import { EnvironmentId, type ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";

import { environmentThreadShells } from "~/state/threads";

// Keyed and answered by strings, so a list re-renders only when which threads merged changes.
const mergedThreadsAtom = Atom.family((refsKey: string) => {
  const refs = refsKey.split("\n").flatMap((line) => {
    const [environmentId, threadId] = line.split("\t");
    return environmentId === undefined || threadId === undefined
      ? []
      : [scopeThreadRef(EnvironmentId.make(environmentId), ThreadId.make(threadId))];
  });
  return Atom.make((get) =>
    refs
      .filter((ref) => {
        const shell = get(environmentThreadShells.quietThreadShellAtom(ref));
        return shell !== null && threadRowMergedPullRequest(shell) !== null;
      })
      .map(scopedThreadKey)
      .join("\n"),
  ).pipe(Atom.withLabel("fork-merge-strips"));
});

const NO_MERGED_ATOM = Atom.make("");

/** The keys (scopedThreadKey) of the threads among `refs` whose own current PR has merged. */
export function useMergedThreadKeys(refs: ReadonlyArray<ScopedThreadRef>): ReadonlySet<string> {
  const refsKey = refs.map((ref) => `${ref.environmentId}\t${ref.threadId}`).join("\n");
  const merged = useAtomValue(refsKey === "" ? NO_MERGED_ATOM : mergedThreadsAtom(refsKey));
  return new Set(merged === "" ? [] : merged.split("\n"));
}
