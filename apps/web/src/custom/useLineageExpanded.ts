import * as Schema from "effect/Schema";

import { useLocalStorage, writeLocalStorageValue } from "~/hooks/useLocalStorage";

const KEY = "t3code:thread-details:lineage-expanded";

/** Whether the thread details' Lineage is open, in every thread. */
export function useLineageExpanded() {
  const [expanded] = useLocalStorage(KEY, false, Schema.Boolean);
  // Storage that rejects the write must not keep the agents out of reach.
  const setExpanded = (next: boolean) =>
    writeLocalStorageValue(KEY, next, false, Schema.Boolean, { keepRejected: true });
  return [expanded, setExpanded] as const;
}
