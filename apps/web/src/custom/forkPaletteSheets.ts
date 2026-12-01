/** Mounts only the active fork palette's CSSStyleSheet via adoptedStyleSheets in cascade order. */
import { enabled, palettes, post } from "virtual:fork-palette-sheets";

type PaletteId = keyof typeof palettes;

const sheetCache = new Map<string, CSSStyleSheet>();
const ownedSheets = new WeakSet<CSSStyleSheet>();
let appliedKey: string | null = null;

function getOrCreateSheet(key: string, parts: readonly string[]): CSSStyleSheet | null {
  const cached = sheetCache.get(key);
  if (cached !== undefined) return cached;
  if (typeof CSSStyleSheet === "undefined") return null;
  const css = parts.filter((part) => part.trim().length > 0).join("\n");
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  sheetCache.set(key, sheet);
  ownedSheets.add(sheet);
  return sheet;
}

export function syncForkPaletteSheets(activePalette: PaletteId | null): void {
  if (!enabled || typeof document === "undefined" || !Array.isArray(document.adoptedStyleSheets)) {
    return;
  }
  const key = activePalette ?? "none";
  if (appliedKey === key) return;

  const nextForkSheets: CSSStyleSheet[] = [];
  if (activePalette !== null) {
    const paletteSheet = getOrCreateSheet(activePalette, palettes[activePalette]);
    if (paletteSheet !== null) nextForkSheets.push(paletteSheet);
  }
  const postSheet = getOrCreateSheet("__post__", post);
  if (postSheet !== null) nextForkSheets.push(postSheet);

  const foreign = document.adoptedStyleSheets.filter((sheet) => !ownedSheets.has(sheet));
  document.adoptedStyleSheets = [...foreign, ...nextForkSheets];
  appliedKey = key;
}
