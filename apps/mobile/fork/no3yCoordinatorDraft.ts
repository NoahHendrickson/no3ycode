/**
 * The New agent draft's Coordinator switch — see `.fork/customizations.yaml#fork-coordinator-threads`.
 * Held by composer draft key and session-only like web's, so a draft reopened after a restart
 * starts switched off. A send carries it on the queued task (`coordinator`).
 */
import { useAtomValue } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";

import { appAtomRegistry } from "../src/state/atom-registry";

export const no3yCoordinatorDraftsAtom = Atom.make<ReadonlySet<string>>(new Set<string>()).pipe(
  Atom.keepAlive,
  Atom.withLabel("no3y-coordinator-drafts"),
);

export function setNo3yCoordinatorDraft(draftKey: string, on: boolean): void {
  const current = appAtomRegistry.get(no3yCoordinatorDraftsAtom);
  if (current.has(draftKey) === on) return;
  const next = new Set(current);
  if (on) next.add(draftKey);
  else next.delete(draftKey);
  appAtomRegistry.set(no3yCoordinatorDraftsAtom, next);
}

export function isNo3yCoordinatorDraft(draftKey: string): boolean {
  return appAtomRegistry.get(no3yCoordinatorDraftsAtom).has(draftKey);
}

export function useNo3yCoordinatorDraft(draftKey: string | null): boolean {
  return useAtomValue(no3yCoordinatorDraftsAtom, (on) => draftKey !== null && on.has(draftKey));
}
