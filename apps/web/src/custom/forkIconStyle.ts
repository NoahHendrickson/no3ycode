/**
 * Filled or outlined icons — see `.fork/customizations.yaml#fork-icon-style`.
 *
 * Device-local, like the palette. The lucide-react shim (custom/icons/lucide-hugeicons) reads
 * this, so nothing here may import a module that reaches the shim.
 */
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
} from "~/hooks/useLocalStorage";

import { forkPaletteFillsIcons, useActiveForkPalette } from "./forkActivePalette";
import type { ForkPalettePreference } from "./forkTheme";

const STORAGE_KEY = "t3code:fork:icon-style:v1";

export const FORK_ICON_STYLES = ["filled", "outline"] as const;
export type ForkIconStyle = (typeof FORK_ICON_STYLES)[number];

export const FORK_ICON_STYLE_LABELS: Record<ForkIconStyle, string> = {
  filled: "Filled",
  outline: "Outline",
};

const ForkIconStyleSchema = Schema.Literals(FORK_ICON_STYLES);

// Every themed icon on screen reads this, so storage is decoded once per change and one window
// listener serves them all.
const listeners = new Set<() => void>();
let snapshot: ForkIconStyle | null | undefined;

function getSnapshot(): ForkIconStyle | null {
  if (snapshot === undefined) {
    try {
      snapshot = getLocalStorageItem(STORAGE_KEY, ForkIconStyleSchema);
    } catch {
      snapshot = null;
    }
  }
  return snapshot;
}

function notify(): void {
  snapshot = undefined;
  for (const listener of listeners) listener();
}

function handleStorage(event: StorageEvent): void {
  if (event.key === STORAGE_KEY || event.key === null) notify();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    // Another tab may have changed the pick while nothing here was listening.
    snapshot = undefined;
    window.addEventListener("storage", handleStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", handleStorage);
  };
}

/** null clears the pick, so each icon draws its default again. */
export function setForkIconStyle(style: ForkIconStyle | null): void {
  try {
    if (style === null) removeLocalStorageItem(STORAGE_KEY);
    else setLocalStorageItem(STORAGE_KEY, style, ForkIconStyleSchema);
  } catch (error) {
    console.error("[fork-icon-style] Could not store the icon style.", error);
  }
  // Re-read rather than trusting `style`: a failed write must not show a choice
  // that a reload would drop.
  notify();
}

/** The stored pick, null while none is. */
export function useForkIconStylePick(): ForkIconStyle | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

/** Until a style is picked, `themed` fills under the fork palettes and `fill` under every theme. */
type UnpickedFill = "themed" | "fill";

export function forkIconFills(
  pick: ForkIconStyle | null,
  unpicked: UnpickedFill,
  palette: ForkPalettePreference,
): boolean {
  if (pick !== null) return pick === "filled";
  return unpicked === "fill" || forkPaletteFillsIcons(palette);
}

/** Whether an icon whose fill is only style (not a pinned or selected state) draws it. */
export function useForkIconFills(unpicked: UnpickedFill): boolean {
  const pick = useForkIconStylePick();
  return forkIconFills(pick, unpicked, useActiveForkPalette());
}
