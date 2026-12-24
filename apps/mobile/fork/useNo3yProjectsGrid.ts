/**
 * Whether Home shows its Projects as a grid of tiles — see
 * `.fork/customizations.yaml#no3y-projects-grid`. Per device, in mobile preferences.
 */
import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { mobilePreferencesAtom, saveMobilePreferences } from "../src/state/preferences";
import { useAtomCommand } from "../src/state/use-atom-command";

export function useNo3yProjectsGrid() {
  const preferencesResult = useAtomValue(mobilePreferencesAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const loaded = AsyncResult.isSuccess(preferencesResult);
  const on = loaded && preferencesResult.value.no3yProjectsGrid === true;
  const toggle = () => {
    if (!loaded) return;
    void savePreferences({
      transform: (current) => ({ no3yProjectsGrid: current.no3yProjectsGrid !== true }),
    });
  };
  return { on, toggle };
}
