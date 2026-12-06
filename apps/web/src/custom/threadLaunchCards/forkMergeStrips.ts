/**
 * Which threads of a reply's row list have merged their own PR, read live — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Their rows give way to one merge strip.
 */
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { threadRowMergedPullRequest } from "@t3tools/client-runtime/fork-thread-row-live-state";
import type { EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Equal } from "effect";
import { Atom } from "effect/reactivity";

import { environmentThreadShells } from "~/state/threads";

import { type ForkThreadRow, forkThreadRowRef } from "./threadLaunch.logic";

export interface MergedThread {
  /** Its scopedThreadKey. */
  readonly key: string;
  /** Null until the PR's snapshot says when. */
  readonly mergedAt: string | null;
  /** It has next steps open to its owner (fork-next-steps). */
  readonly offers: boolean;
}

const NO_MERGED: ReadonlyArray<MergedThread> = [];

// Compared by value, so a list re-renders only when one of its threads merges.
const mergedThreadsAtom = Atom.family((threadKeys: string) => {
  const refs = threadKeys.split("\n").flatMap((key) => parseScopedThreadKey(key) ?? []);
  return Atom.make((get) =>
    refs.flatMap((ref): MergedThread[] => {
      const shell = get(environmentThreadShells.quietThreadShellAtom(ref));
      const link = shell === null ? null : threadRowMergedPullRequest(shell);
      return link === null
        ? []
        : [
            {
              key: scopedThreadKey(ref),
              mergedAt: link.snapshot?.mergedAt ?? null,
              offers: shell?.source.forkNextSteps !== undefined,
            },
          ];
    }),
  ).pipe(
    Atom.withEquality<ReadonlyArray<MergedThread>>(Equal.equals),
    Atom.withLabel("fork-merge-strips"),
  );
});

const EMPTY_ATOM = Atom.make(NO_MERGED);

/** The threads of these rows whose own current PR has merged. */
export function useMergedThreads(
  rows: ReadonlyArray<ForkThreadRow>,
  activeEnvironmentId: EnvironmentId,
): ReadonlyArray<MergedThread> {
  const threadKeys = rows
    .flatMap((row) => {
      const ref = forkThreadRowRef(row, activeEnvironmentId);
      return ref === null ? [] : [scopedThreadKey(ref)];
    })
    .join("\n");
  return useAtomValue(threadKeys === "" ? EMPTY_ATOM : mergedThreadsAtom(threadKeys));
}
