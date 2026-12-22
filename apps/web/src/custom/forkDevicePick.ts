/**
 * A device-local choice React reads, null until one is picked: the working indicator
 * (forkWorkingMark.ts) and the icon style (forkIconStyle.ts). A setting the stylesheets read
 * from the root is forkRootSetting.ts instead.
 *
 * The lucide-react shim reaches this through forkIconStyle.ts, so nothing here may import a
 * module that reaches the shim.
 */
import type * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
} from "~/hooks/useLocalStorage";

export interface ForkDevicePick<T> {
  /** The stored pick, null while none is, and its setter, which keeps one identity. */
  readonly usePick: () => [T | null, (pick: T | null) => void];
  /** null clears the pick, so the default applies again. */
  readonly set: (pick: T | null) => void;
}

// One module-level store per pick rather than `useLocalStorage` per reader: every icon and
// working row mounts one, some re-rendering on each streamed chunk. Storage is decoded once per
// change and one window listener serves them all.
export function createForkDevicePick<T extends string>(options: {
  readonly storageKey: string;
  readonly schema: Schema.Codec<T, string>;
  /** An older key read while nothing is stored under the current one; any write removes it. */
  readonly legacy?: { readonly storageKey: string; readonly migrate: (stored: T) => T | null };
}): ForkDevicePick<T> {
  const { storageKey, schema, legacy } = options;
  const listeners = new Set<() => void>();
  let snapshot: T | null | undefined;

  const read = (): T | null => {
    try {
      const picked = getLocalStorageItem(storageKey, schema);
      if (picked !== null || !legacy) return picked;
      const stored = getLocalStorageItem(legacy.storageKey, schema);
      return stored === null ? null : legacy.migrate(stored);
    } catch {
      return null;
    }
  };

  const getSnapshot = (): T | null => {
    if (snapshot === undefined) snapshot = read();
    return snapshot;
  };

  const notify = () => {
    snapshot = undefined;
    for (const listener of listeners) listener();
  };

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === storageKey || event.key === legacy?.storageKey) {
      notify();
    }
  };

  const subscribe = (listener: () => void) => {
    if (listeners.size === 0) {
      // Another tab may have changed the pick while nothing here was listening.
      snapshot = undefined;
      window.addEventListener("storage", handleStorage);
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) window.removeEventListener("storage", handleStorage);
    };
  };

  const set = (pick: T | null) => {
    try {
      if (legacy) removeLocalStorageItem(legacy.storageKey);
      if (pick === null) removeLocalStorageItem(storageKey);
      else setLocalStorageItem(storageKey, pick, schema);
    } catch (error) {
      console.error(`[fork-device-pick] Could not store ${storageKey}.`, error);
    }
    // Re-read rather than trusting `pick`: a failed write must not show a choice
    // that a reload would drop.
    notify();
  };

  return {
    usePick: () => [useSyncExternalStore(subscribe, getSnapshot, () => null), set],
    set,
  };
}
