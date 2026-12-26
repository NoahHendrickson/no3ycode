import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WRAPPED_UNTIL } from "@t3tools/shared/wrappedEveryone";
import * as Atom from "effect/reactivity/Atom";

import { type EnvironmentCatalogState, enabledEnvironmentIds } from "./connections.ts";
import type { EnvironmentThreadShell } from "./models.ts";

/* fork:begin fork-hidden-wrapped — see .fork/customizations.yaml#fork-hidden-wrapped
   Hides every way into Wrapped. The /wrapped address still opens it. */
export const FORK_SHOWS_WRAPPED: boolean = false;
/* fork:end fork-hidden-wrapped */

/**
 * Whether Wrapped has something to tell this person. Reads the thread list the client already has,
 * because Wrapped itself loads no history until someone opens it.
 */
export function createHasWrappedYearAtom(input: {
  readonly threadShellsAtom: Atom.Atom<ReadonlyArray<EnvironmentThreadShell>>;
  readonly catalogValueAtom: Atom.Atom<EnvironmentCatalogState>;
  readonly olderSettledAtom: (
    environmentId: EnvironmentId,
  ) => Atom.Atom<{ readonly counts: ReadonlyMap<unknown, number> } | null>;
}) {
  return Atom.make((get) => {
    /* fork:begin fork-hidden-wrapped — see .fork/customizations.yaml#fork-hidden-wrapped */
    if (!FORK_SHOWS_WRAPPED) return false;
    /* fork:end fork-hidden-wrapped */
    if (get(input.threadShellsAtom).some((thread) => thread.createdAt < WRAPPED_UNTIL)) return true;
    // Threads settled a while ago are only counted, not listed.
    for (const environmentId of enabledEnvironmentIds(get(input.catalogValueAtom))) {
      const counts = get(input.olderSettledAtom(environmentId))?.counts.values() ?? [];
      for (const count of counts) if (count > 0) return true;
    }
    return false;
  }).pipe(Atom.withLabel("has-wrapped-year"));
}
