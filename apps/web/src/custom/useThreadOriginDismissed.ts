import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { useLocalStorage } from "~/hooks/useLocalStorage";

const dismissed = Schema.NullOr(Schema.Boolean);

export function useThreadOriginDismissed(threadRef: ScopedThreadRef) {
  return useLocalStorage(
    `t3code:fork:thread-origin-dismissed:${scopedThreadKey(threadRef)}`,
    null,
    dismissed,
  );
}
