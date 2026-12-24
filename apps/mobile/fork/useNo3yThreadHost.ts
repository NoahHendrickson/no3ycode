/**
 * Whether the open thread hosts a Threads sheet, its badge and its saved section folds — see
 * `.fork/customizations.yaml#no3y-sprint-threads-sheet`. Primitive atoms, so the thread bar
 * re-renders only when the kind or the count changes, not on every shell update.
 */
import { useAtomValue } from "@effect/atom-react";
import { isHostChild, type HostChildGroupKey } from "@t3tools/client-runtime/fork-bot-work-roster";
import { arrayElementsEqual } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { useEffect } from "react";

import { appAtomRegistry } from "../src/state/atom-registry";
import { mobilePreferencesAtom, saveMobilePreferences } from "../src/state/preferences";
import { useAtomCommand } from "../src/state/use-atom-command";
import { environmentThreadShells, threadFamilies } from "../src/state/threads";
import {
  hostSectionFolded,
  toggleHostSection,
  countNo3yHostNeedsYou,
  no3yHostKind,
  type No3yHostKind,
} from "./no3yHostSheet";

const NO_HOST_ATOM = Atom.make<No3yHostKind | null>(null).pipe(
  Atom.withLabel("no3y-thread-host:none"),
);
const NO_COUNT_ATOM = Atom.make(0).pipe(Atom.withLabel("no3y-thread-host-needs-you:none"));

function refOf(key: string) {
  const [environmentId, threadId] = JSON.parse(key) as [string, string];
  return { environmentId: EnvironmentId.make(environmentId), threadId: ThreadId.make(threadId) };
}

const hostKindAtom = Atom.family((key: string) =>
  Atom.make((get) => {
    const shell = get(environmentThreadShells.threadShellAtom(refOf(key)));
    return shell === null ? null : no3yHostKind(shell);
  }).pipe(Atom.withLabel(`no3y-thread-host:${key}`)),
);

const needsYouAtom = Atom.family((key: string) =>
  Atom.make((get) =>
    countNo3yHostNeedsYou(get(environmentThreadShells.quietThreadShellsAtom), refOf(key)),
  ).pipe(Atom.withLabel(`no3y-thread-host-needs-you:${key}`)),
);

const hostChildrenAtom = Atom.family((key: string) => {
  const host = refOf(key);
  return Atom.make((get): ReadonlyArray<EnvironmentThreadShell> =>
    get(environmentThreadShells.quietThreadShellsAtom).filter((thread) =>
      isHostChild(thread, host),
    ),
  ).pipe(
    Atom.withEquality<ReadonlyArray<EnvironmentThreadShell>>(arrayElementsEqual),
    Atom.withLabel(`no3y-thread-host-children:${key}`),
  );
});

/** Only this host's child thread shells, so unrelated thread updates do not re-render its sheet. */
export function useNo3yHostChildren(ref: {
  readonly environmentId: string;
  readonly threadId: string;
}): ReadonlyArray<EnvironmentThreadShell> {
  return useAtomValue(hostChildrenAtom(JSON.stringify([ref.environmentId, ref.threadId])));
}

/** Whether the thread is a sprint or a coordinator, without following its live shell's ticks. */
export function useNo3yHostKind(ref: {
  readonly environmentId: string;
  readonly threadId: string;
}): No3yHostKind | null {
  return useAtomValue(hostKindAtom(JSON.stringify([ref.environmentId, ref.threadId])));
}

/** The thread's host kind and how many of its children need the owner; null for other threads. */
export function useNo3yThreadHost(
  ref: { readonly environmentId: string; readonly threadId: string } | undefined,
): { readonly kind: No3yHostKind; readonly needsYou: number } | null {
  const key = ref === undefined ? null : JSON.stringify([ref.environmentId, ref.threadId]);
  const kind = useAtomValue(key === null ? NO_HOST_ATOM : hostKindAtom(key));
  const needsYou = useAtomValue(kind === null || key === null ? NO_COUNT_ATOM : needsYouAtom(key));
  return kind === null ? null : { kind, needsYou };
}

/** Keeps a host's thread family in the shell rows while `held`: the shell leaves out its older
    settled children and idle subagents, which the Threads sheet lists and the transcript's rows read. */
export function useNo3yHostFamily(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  held: boolean,
): void {
  useEffect(() => {
    if (!held) return;
    return threadFamilies.mount(appAtomRegistry, environmentId, threadId);
  }, [environmentId, threadId, held]);
}

export function useNo3yHostSectionFolds(host: ScopedThreadRef) {
  const preferences = useAtomValue(mobilePreferencesAtom);
  const save = useAtomCommand(saveMobilePreferences);
  const loaded = AsyncResult.isSuccess(preferences);
  const saved = loaded ? (preferences.value.no3yHostToggledSections ?? []) : [];
  return {
    folded: (key: HostChildGroupKey) => hostSectionFolded(saved, host, key),
    toggle: (key: HostChildGroupKey) => {
      if (!loaded) return;
      void save({
        transform: (current) => ({
          no3yHostToggledSections: toggleHostSection(
            current.no3yHostToggledSections ?? [],
            host,
            key,
          ),
        }),
      });
    },
  };
}
