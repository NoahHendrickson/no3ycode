/**
 * Working indicator choice — see `.fork/customizations.yaml#fork-working-mark`.
 *
 * Which mark a running agent draws; every fork palette defaults to the bead
 * ring, an upstream theme to the helix. Device-local, like the palette: a contracts
 * field would put a fork key in a schema upstream owns.
 */
import * as Schema from "effect/Schema";

import { useActiveForkPalette } from "./forkActivePalette";
import { createForkDevicePick } from "./forkDevicePick";
import type { ForkPalette, ForkPalettePreference } from "./forkTheme";

export const FORK_WORKING_MARKS = ["helix", "rain", "bead", "bead-white"] as const;
export type ForkWorkingMark = (typeof FORK_WORKING_MARKS)[number];

/** Each palette's mark until one is picked; an upstream theme (no palette) draws the helix. */
export const FORK_WORKING_MARK_DEFAULTS = {
  basic: "bead",
  "cool-darker": "bead",
  inlet: "bead",
} as const satisfies Record<ForkPalette, ForkWorkingMark>;

function defaultForkWorkingMark(palette: ForkPalettePreference): ForkWorkingMark {
  return palette === null ? "helix" : FORK_WORKING_MARK_DEFAULTS[palette];
}

export const FORK_WORKING_MARK_LABELS: Record<ForkWorkingMark, string> = {
  helix: "DNA helix",
  rain: "Pixel rain",
  bead: "Bead ring",
  "bead-white": "White bead ring",
};

const workingMarkPick = createForkDevicePick({
  storageKey: "t3code:fork:working-mark:v2",
  schema: Schema.Literals(FORK_WORKING_MARKS),
  // v1 stored "helix" for a reset as well as a pick, so only its other picks carry over.
  legacy: {
    storageKey: "t3code:fork:working-mark:v1",
    migrate: (stored) => (stored === "helix" ? null : stored),
  },
});

export const setForkWorkingMark = workingMarkPick.set;
export const useForkWorkingMarkPick = workingMarkPick.usePick;

/** The mark to draw: the pick, else the palette's default. */
export function useForkWorkingMark(): ForkWorkingMark {
  const [picked] = useForkWorkingMarkPick();
  const fallback = defaultForkWorkingMark(useActiveForkPalette());
  return picked ?? fallback;
}
