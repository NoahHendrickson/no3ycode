/**
 * Whether the open thread hosts a Threads sheet, and its badge — see
 * `.fork/customizations.yaml#no3y-sprint-threads-sheet`. Primitive atoms, so the thread bar
 * re-renders only when the kind or the count changes, not on every shell update.
 */
import { useAtomValue } from "@effect/atom-react";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useEffect } from "react";

import { appAtomRegistry } from "../src/state/atom-registry";
import { environmentThreadShells, threadFamilies } from "../src/state/threads";
import { countNo3yHostNeedsYou, no3yHostKind, type No3yHostKind } from "./no3yHostSheet";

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

/** Keeps a thread's family in the shell rows while `ref` is set, as the Threads sheet does. */
export function useNo3yHostFamily(
  ref: { readonly environmentId: EnvironmentId; readonly threadId: ThreadId } | null,
): void {
  const environmentId = ref?.environmentId ?? null;
  const threadId = ref?.threadId ?? null;
  useEffect(() => {
    if (environmentId === null || threadId === null) return;
    return threadFamilies.mount(appAtomRegistry, environmentId, threadId);
  }, [environmentId, threadId]);
}
