/**
 * What Home's threads are grouped by — see `.fork/customizations.yaml#no3y-thread-grouping`. Per
 * device, in mobile preferences.
 */
import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { mobilePreferencesAtom, saveMobilePreferences } from "../src/state/preferences";
import { useAtomCommand } from "../src/state/use-atom-command";
import type { No3yThreadGrouping } from "./mobileStatusGrouping";

export function useNo3yThreadGrouping() {
  const preferencesResult = useAtomValue(mobilePreferencesAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const grouping: No3yThreadGrouping =
    (AsyncResult.isSuccess(preferencesResult) && preferencesResult.value.no3yThreadGrouping) ||
    "status";
  const setGrouping = (next: No3yThreadGrouping) => {
    void savePreferences({ no3yThreadGrouping: next });
  };
  return { grouping, setGrouping };
}
