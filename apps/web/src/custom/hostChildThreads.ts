/**
 * The child threads of a project or coordinator that the shell leaves out (finished subagents,
 * older settled threads) — see `.fork/customizations.yaml#sidebar-section-mark-read`. Read without
 * mounting the family, which would re-render every list of threads.
 */
import { forkBotPeers, forkRemoteOwner, forkRemoteOwnerRef } from "@t3tools/shared/forkBotTags";
import { isHostChild } from "@t3tools/client-runtime/fork-bot-work-roster";
import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import {
  type EnvironmentThreadShell,
  scopeThreadShell,
} from "@t3tools/client-runtime/state/models";
import { hiddenThreadKeys, threadFamilyRead } from "@t3tools/client-runtime/state/threads";
import type { ScopedThreadRef } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import { Atom, AtomRegistry } from "effect/reactivity";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { serverEnvironment } from "~/state/server";
import { environmentThreadShells, threadFamilies } from "~/state/threads";

export const hostFamiliesAtom = Atom.family((key: string) =>
  Atom.make((get) => {
    const host = parseThreadKey(key);
    const shell = get(environmentThreadShells.quietThreadShellAtom(host));
    return [
      host,
      ...forkBotPeers(shell?.source.tags).map((environmentId) => ({
        environmentId,
        threadId: forkRemoteOwner(host.environmentId, host.threadId),
      })),
    ];
  }).pipe(Atom.withEquality(Equal.equals), Atom.withLabel(`fork-host-families:${key}`)),
);

const hostAtom = Atom.family((key: string) => {
  const { environmentId, threadId } = parseThreadKey(key);
  const host = forkRemoteOwnerRef(threadId) ?? { environmentId, threadId };
  return Atom.make((get): ReadonlyArray<EnvironmentThreadShell> => {
    const threads = get(threadFamilies.omittedRowsAtom(environmentId, threadId));
    if (threads.length === 0) return [];
    const hidden = hiddenThreadKeys(
      [
        {
          environmentId,
          threads,
          hiddenTags: get(serverEnvironment.hiddenThreadTagsAtom(environmentId)),
        },
      ],
      get(environmentThreadShells.hiddenThreadKeysAtom),
      new Set([key]),
      get(environmentThreadShells.anyEnvironmentHidingAtom),
    );
    return threads
      .filter((thread) => !hidden.has(threadKey({ environmentId, threadId: thread.id })))
      .map((thread) => scopeThreadShell(environmentId, thread))
      .filter((thread) => isHostChild(thread, host));
  }).pipe(Atom.withLabel(`fork-omitted-host-children:${key}`));
});

const hostsAtom = Atom.family((keys: string) =>
  Atom.make((get) =>
    keys === ""
      ? []
      : keys
          .split("\n")
          .flatMap((key) =>
            get(hostFamiliesAtom(key)).flatMap((ref) => [...get(hostAtom(threadKey(ref)))]),
          ),
  ).pipe(Atom.withLabel(`fork-omitted-hosts-children:${keys}`)),
);

/** Reading it requests each host's family. */
export const omittedHostChildrenAtom = (hosts: ReadonlyArray<ScopedThreadRef>) =>
  hostsAtom(hosts.map(threadKey).join("\n"));

/** The same rows once the host's family read finishes, retrying one that failed. */
export async function readOmittedHostChildren(
  host: ScopedThreadRef,
): Promise<ReadonlyArray<EnvironmentThreadShell>> {
  const rows = await Promise.all(
    appAtomRegistry.get(hostFamiliesAtom(threadKey(host))).map(async (ref) => {
      const family = threadFamilies.familyAtom(ref.environmentId, ref.threadId);
      if (threadFamilyRead(appAtomRegistry.get(family)) === "failed") {
        threadFamilies.refresh(appAtomRegistry, ref.environmentId, ref.threadId);
      }
      await Effect.runPromise(
        AtomRegistry.getResult(appAtomRegistry, family, { suspendOnWaiting: true }).pipe(
          Effect.timeout("5 seconds"),
          Effect.ignore,
        ),
      );
      return appAtomRegistry.get(hostAtom(threadKey(ref)));
    }),
  );
  return rows.flat();
}
