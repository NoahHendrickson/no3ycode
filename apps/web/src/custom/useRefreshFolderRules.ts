/** Runs a rules refresh for each listed sprint, once a session and again when it is renamed — see
    `.fork/customizations.yaml#fork-sprint-rules-refresh`. */
import { RegistryContext } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { useContext, useEffect } from "react";

/** The title each folder was last refreshed, found current, or is being refreshed under. */
const checked = new Map<string, string>();
/** A folder's refreshes run one after another, so a rename during one is the last written. */
const running = new Map<string, Promise<void>>();
/** When a folder's last attempt failed. A connection still coming up fails once and is retried;
    a client that cannot read or write the host's files keeps failing, once a minute at most. */
const failedAt = new Map<string, number>();
const RETRY_AFTER_MS = 60_000;

/** `refresh` gives the work to run, or null for an item that cannot be refreshed yet (no folder, or
    what it needs has not loaded); that item waits for a later render. */
export function useRefreshFolderRules<
  Item extends {
    readonly environmentId: EnvironmentId;
    readonly id: string;
    readonly title: string;
  },
>(
  items: ReadonlyArray<Item>,
  refresh: (item: Item, registry: AtomRegistry.AtomRegistry) => (() => Promise<void>) | null,
): void {
  const registry = useContext(RegistryContext);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes the listed folders' rule files on their host, once per folder and title per session unless it failed
  useEffect(() => {
    for (const item of items) {
      const key = `${item.environmentId}:${item.id}`;
      if (checked.get(key) === item.title) continue;
      if (Date.now() - (failedAt.get(key) ?? -Infinity) < RETRY_AFTER_MS) continue;
      const work = refresh(item, registry);
      if (work === null) continue;
      checked.set(key, item.title);
      const run = (running.get(key) ?? Promise.resolve()).then(work).catch(() => {
        if (checked.get(key) === item.title) checked.delete(key);
        failedAt.set(key, Date.now());
      });
      running.set(key, run);
    }
  }, [items, refresh, registry]);
}
