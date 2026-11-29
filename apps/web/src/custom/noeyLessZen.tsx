/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * The NoeyLessZen setting — see `.fork/customizations.yaml#fork-quiet-live-turn`. Off by default:
 * a running turn keeps one climbing summary row. Device-local, like the fork's other display
 * choices: a contracts field would put a fork key in a schema upstream owns.
 */
import * as Schema from "effect/Schema";

import { SettingResetButton, SettingsRow } from "~/components/settings/settingsLayout";
import { useScopedSettings } from "~/components/settings/useScopedSettings";
import { Switch } from "~/components/ui/switch";
import { useLocalStorage } from "~/hooks/useLocalStorage";

const NOEY_LESS_ZEN_STORAGE_KEY = "t3code:fork:noey-less-zen:v1";

export function useNoeyLessZen(): [boolean, (value: boolean) => void] {
  return useLocalStorage(NOEY_LESS_ZEN_STORAGE_KEY, false, Schema.Boolean);
}

/** Settings › Chat › Activity. Zen shows no reply until the turn ends, so there it is off. */
export function NoeyLessZenRow() {
  const [enabled, setEnabled] = useNoeyLessZen();
  const zen = useScopedSettings((settings) => settings.toolCallVisibility === "zen");
  return (
    <SettingsRow
      title="NoeyLessZen"
      description={
        zen
          ? "Not available while Tool calls in chat is Zen, which shows only final answers."
          : "While an agent works, show what it says after every 10 or so steps, once it carries on, so a long turn reads as chunks of steps instead of one climbing row. Saved on this device."
      }
      devicePreference
      resetAction={
        enabled ? (
          <SettingResetButton
            ariaLabel="Reset NoeyLessZen to default"
            onClick={() => setEnabled(false)}
          />
        ) : null
      }
      control={
        <Switch
          checked={enabled && !zen}
          disabled={zen}
          onCheckedChange={setEnabled}
          aria-label="NoeyLessZen"
        />
      }
    />
  );
}
