/**
 * The NoeyLessZen setting — see `.fork/customizations.yaml#fork-quiet-live-turn`. Off by default:
 * a running turn keeps one climbing summary row. Device-local, like the fork's other display
 * choices: a contracts field would put a fork key in a schema upstream owns.
 */
import * as Schema from "effect/Schema";

import { useLocalStorage } from "~/hooks/useLocalStorage";

const NOEY_LESS_ZEN_STORAGE_KEY = "t3code:fork:noey-less-zen:v1";

export function useNoeyLessZen(): [boolean, (value: boolean) => void] {
  return useLocalStorage(NOEY_LESS_ZEN_STORAGE_KEY, false, Schema.Boolean);
}
