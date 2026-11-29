/**
 * The New agent draft's Coordinator switch — see `.fork/customizations.yaml#fork-coordinator-threads`.
 * Held by composer draft key and session-only like web's, so a draft reopened after a restart
 * starts switched off. A send carries it on the queued task (`coordinator`).
 */
import { useSyncExternalStore } from "react";

let draftsOn: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setNo3yCoordinatorDraft(draftKey: string, on: boolean): void {
  if (draftsOn.has(draftKey) === on) return;
  const next = new Set(draftsOn);
  if (on) next.add(draftKey);
  else next.delete(draftKey);
  draftsOn = next;
  for (const listener of listeners) listener();
}

export function isNo3yCoordinatorDraft(draftKey: string): boolean {
  return draftsOn.has(draftKey);
}

export function useNo3yCoordinatorDraft(draftKey: string | null): boolean {
  const read = () => draftKey !== null && draftsOn.has(draftKey);
  return useSyncExternalStore(subscribe, read, read);
}
