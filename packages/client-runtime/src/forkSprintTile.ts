/**
 * A sprint's tile — see `.fork/customizations.yaml#fork-sprint-tiles`, shared with iOS. The web
 * client makes it from the sprint's folders' favicons and writes it to `icon.json` in the sprint's
 * folder; every client draws the tile's fill and glass edge live from the colour in it, vivid in light
 * themes and muted in dark ones.
 */
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as Schema from "effect/Schema";

/** The tile's file, in the sprint's folder. */
export const SPRINT_TILE_FILE = "icon.json";
/** Raise it when the generator's output changes, so existing tiles are made again. */
export const SPRINT_TILE_VERSION = 1;
/** Width over height (owner, 2026-12-05: a little wider than tall). */
export const SPRINT_TILE_ASPECT = 1.25;

const HexColor = Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/));
const PngDataUrl = Schema.String.check(
  Schema.isMaxLength(64 * 1024),
  Schema.isPattern(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/),
);

export const SprintTile = Schema.Struct({
  version: Schema.Number,
  /** `glyph`: a white mark from the favicon. `art`: the favicon itself. `monogram`: no favicon. */
  kind: Schema.Literals(["glyph", "art", "monogram"]),
  /** The favicon's main colour, which the fill is drawn from; null has none (graphite). */
  color: Schema.NullOr(HexColor),
  image: Schema.optional(PngDataUrl),
  /** The project whose favicon it was made from, and that favicon's revision. */
  source: Schema.optional(Schema.Struct({ projectId: Schema.String, revision: Schema.String })),
});
export type SprintTile = typeof SprintTile.Type;

const decodeTile = Schema.decodeUnknownOption(Schema.fromJsonString(SprintTile));

/** The tile in `icon.json`, or null when it is missing, unreadable or from another version. */
export function decodeSprintTile(text: string | null): SprintTile | null {
  if (text === null) return null;
  const decoded = decodeTile(text);
  return decoded._tag === "Some" && decoded.value.version === SPRINT_TILE_VERSION
    ? decoded.value
    : null;
}

export type Oklab = readonly [number, number, number];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function rgbToOklab(r: number, g: number, b: number): Oklab {
  const lr = toLinear(r / 255);
  const lg = toLinear(g / 255);
  const lb = toLinear(b / 255);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToHex([L, a, b]: Oklab): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${linear
    .map((v) =>
      Math.round(255 * clamp01(toGamma(clamp01(v))))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export const oklabChroma = ([, a, b]: Oklab) => Math.hypot(a, b);
export const oklabHue = ([, a, b]: Oklab) => Math.atan2(b, a);
const fromLch = (L: number, C: number, h: number): Oklab => [L, C * Math.cos(h), C * Math.sin(h)];

export type SprintTileScheme = "light" | "dark";

/** A favicon's main colour as a tile stores it. */
export const sprintTileColor = (base: Oklab | null): string | null =>
  base === null ? null : oklabToHex(base);

const hexToOklab = (hex: string): Oklab => {
  const value = Number.parseInt(hex.slice(1), 16);
  return rgbToOklab((value >> 16) & 255, (value >> 8) & 255, value & 255);
};

/** Light themes take the colour vivid; dark ones muted (owner, 2026-12-05). Yellows sit lighter,
    or they go muddy. Every tile is held to its theme's band so the set reads as one. */
const BANDS = {
  light: { lightness: [0.55, 0.7], yellowLightness: [0.72, 0.8], chroma: [0.08, 0.17], ramp: 0.03 },
  dark: {
    lightness: [0.52, 0.52],
    yellowLightness: [0.6, 0.6],
    chroma: [0.025, 0.055],
    ramp: 0.02,
  },
} as const;

const within = (value: number, [low, high]: readonly [number, number]) =>
  Math.min(high, Math.max(low, value));

/** The fill's ends and the edge's highlight tint for a stored colour. */
function sprintTileColors(color: string | null, scheme: SprintTileScheme) {
  if (color === null) {
    return { top: oklabToHex([0.4, 0, 0]), bottom: oklabToHex([0.34, 0, 0]), ink: "#ececec" };
  }
  const base = hexToOklab(color);
  const band = BANDS[scheme];
  const h = oklabHue(base);
  const degrees = ((h * 180) / Math.PI + 360) % 360;
  const yellow = degrees > 60 && degrees < 115;
  const L = within(base[0], yellow ? band.yellowLightness : band.lightness);
  const C = within(oklabChroma(base), band.chroma);
  return {
    top: oklabToHex(fromLch(L + band.ramp, C * 0.95, h)),
    bottom: oklabToHex(fromLch(L - band.ramp, C * 1.03, h)),
    ink: oklabToHex(fromLch(0.93, Math.min(C, 0.1), h)),
  };
}

/** A tile with no favicon: the sprint name's monogram on a colour hashed from it. */
export function sprintMonogramTile(name: string): SprintTile {
  let hash = 0;
  for (const glyph of name.normalize("NFKC").trim().toLocaleLowerCase("en-US")) {
    hash = (hash * 31 + (glyph.codePointAt(0) ?? 0)) % 360;
  }
  return {
    version: SPRINT_TILE_VERSION,
    kind: "monogram",
    color: oklabToHex(fromLch(0.62, 0.13, (hash / 360) * Math.PI * 2)),
  };
}

export function sprintTileMonogram(name: string): string {
  return projectMonogram(name);
}

function withAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** The glass edge, after the dark PR chip's (`--fork-pr-chip-edge`, ComposerShell.css) scaled to
    the tile's height: sharp highlights top and bottom, dark shadows left and right. Light themes
    get lighter sides and no outer halo, which reads as a smudge there (owner, 2026-12-05). CSS
    `box-shadow` syntax, which React Native's `boxShadow` also takes. */
function sprintTileEdge(ink: string, height: number, scheme: SprintTileScheme): string {
  const side = scheme === "dark" ? 0.3 : 0.14;
  const u = height / 32;
  const px = (v: number) => `${(v * u).toFixed(2)}px`;
  return [
    `inset 0 ${px(1.5)} ${px(2)} -${px(1)} ${withAlpha(ink, 0.55)}`,
    `inset 0 ${px(5)} ${px(6)} -${px(5)} ${withAlpha(ink, 0.16)}`,
    `inset 0 -${px(1.5)} ${px(2)} -${px(1)} ${withAlpha(ink, 0.38)}`,
    `inset ${px(4)} 0 ${px(5)} -${px(4)} rgba(0, 0, 0, ${side})`,
    `inset -${px(4)} 0 ${px(5)} -${px(4)} rgba(0, 0, 0, ${side})`,
    `inset 0 0 0 ${Math.max(0.5, u).toFixed(2)}px ${withAlpha(ink, 0.1)}`,
    ...(scheme === "dark" ? [`0 0 ${px(2)} ${px(1)} rgba(0, 0, 0, 0.25)`] : []),
  ].join(", ");
}

/** The tile's fill (a nearly flat vertical gradient) and glass edge in a theme, as CSS. */
export function sprintTileLook(
  tile: Pick<SprintTile, "color">,
  scheme: SprintTileScheme,
  height: number,
): { readonly background: string; readonly boxShadow: string } {
  const { top, bottom, ink } = sprintTileColors(tile.color, scheme);
  return {
    background: `linear-gradient(180deg, ${top}, ${bottom})`,
    boxShadow: sprintTileEdge(ink, height, scheme),
  };
}

/** The ids of the other projects PROJECTS.md lists, in its order (`id \`…\``). */
export function sprintOtherProjectIds(projectsFile: string | null): string[] {
  if (projectsFile === null) return [];
  return Array.from(projectsFile.matchAll(/\bid `([^`\s]+)`/g), (match) => match[1]!);
}
