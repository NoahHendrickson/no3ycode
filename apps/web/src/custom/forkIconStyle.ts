/**
 * Filled or outlined icons — see `.fork/customizations.yaml#fork-icon-style`.
 *
 * Device-local, like the palette. The lucide-react shim (custom/icons/lucide-hugeicons) reads
 * this, so nothing here may import a module that reaches the shim.
 */
import * as Schema from "effect/Schema";

import { forkPaletteFillsIcons, useActiveForkPalette } from "./forkActivePalette";
import { createForkDevicePick } from "./forkDevicePick";
import type { ForkPalettePreference } from "./forkTheme";

export const FORK_ICON_STYLES = ["filled", "outline"] as const;
export type ForkIconStyle = (typeof FORK_ICON_STYLES)[number];

export const FORK_ICON_STYLE_LABELS: Record<ForkIconStyle, string> = {
  filled: "Filled",
  outline: "Outline",
};

const iconStylePick = createForkDevicePick({
  storageKey: "t3code:fork:icon-style:v1",
  schema: Schema.Literals(FORK_ICON_STYLES),
});

export const useForkIconStylePick = iconStylePick.usePick;

/**
 * When an icon fills. `stroke` never does. The other two follow the picked style and differ only
 * until one is picked: `themed` then fills under the fork palettes, `styled` under every theme.
 */
export type ForkIconFill = "stroke" | "themed" | "styled";

export function forkIconFills(
  pick: ForkIconStyle | null,
  policy: ForkIconFill,
  palette: ForkPalettePreference,
): boolean {
  if (policy === "stroke") return false;
  if (pick !== null) return pick === "filled";
  return policy === "styled" || forkPaletteFillsIcons(palette);
}

/** Whether an icon whose fill is only style (not a pinned or selected state) draws it. */
export function useForkIconFills(policy: ForkIconFill): boolean {
  const [pick] = useForkIconStylePick();
  return forkIconFills(pick, policy, useActiveForkPalette());
}

/** The style on screen, null while an unpicked theme mixes outlines with `styled` fills. */
export function useForkIconStyle(): ForkIconStyle | null {
  const themed = useForkIconFills("themed");
  const styled = useForkIconFills("styled");
  if (themed !== styled) return null;
  return themed ? "filled" : "outline";
}
