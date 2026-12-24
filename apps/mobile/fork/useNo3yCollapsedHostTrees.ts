/**
 * Which Home sprint and coordinator rows have their thread tree turned down — see
 * `.fork/customizations.yaml#no3y-home-sprint-tree`. Per host, remembered on the device in mobile
 * preferences, as the Snoozed and Settled shelves are.
 */
import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { mobilePreferencesAtom, saveMobilePreferences } from "../src/state/preferences";
import { useAtomCommand } from "../src/state/use-atom-command";

const NONE: readonly string[] = [];

/** `keys` without `key` when it holds it, else with it added. */
function toggledHostTreeKeys(keys: readonly string[], key: string): readonly string[] {
  return keys.includes(key) ? keys.filter((held) => held !== key) : [...keys, key];
}

export function useNo3yCollapsedHostTrees() {
  const preferencesResult = useAtomValue(mobilePreferencesAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const loaded = AsyncResult.isSuccess(preferencesResult);
  const collapsed = loaded ? (preferencesResult.value.no3yCollapsedHostTrees ?? NONE) : NONE;

  // The transform reads optimistic state, so two presses in one frame toggle twice.
  const toggle = (hostKey: string) => {
    if (!loaded) return;
    void savePreferences({
      transform: (current) => ({
        no3yCollapsedHostTrees: toggledHostTreeKeys(
          current.no3yCollapsedHostTrees ?? NONE,
          hostKey,
        ),
      }),
    });
  };

  return { loaded, collapsed, toggle };
}
