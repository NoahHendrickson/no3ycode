/**
 * A sprint's tile — see `.fork/customizations.yaml#fork-sprint-tiles`, shared with iOS. The web
 * client makes it from the sprint's base folder's favicon and writes it to `icon.json` in the sprint's
 * folder; every client draws the tile's fill and edge live for its theme from the colour in it.
 */
import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import { coordinatorFolderPath } from "@t3tools/shared/forkBotTags";
import * as Schema from "effect/Schema";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

/** The tile's file, in the sprint's folder. */
export const SPRINT_TILE_FILE = "icon.json";
/** Raise it when the generator's output changes, so existing tiles are made again. */
export const SPRINT_TILE_VERSION = 1;
/** Width over height (owner, 2026-12-05: a little wider than tall). */
export const SPRINT_TILE_ASPECT = 1.25;
/** Default tile height for web sidebar and iOS host-section rows. */
export const SPRINT_TILE_HEIGHT = 26;
/** How much of the tile's height its mark takes: a white glyph sits smaller than artwork. */
export const SPRINT_TILE_MARK_SHARE = { glyph: 0.6, art: 0.69 } as const;
/** The monogram's font size over the tile's height. */
const SPRINT_TILE_MONOGRAM_SHARE = 0.49;
/** How far the owner can shrink or grow a tile's mark, as a multiple of its share. */
export const SPRINT_TILE_MARK_SCALE = { min: 0.8, max: 1.2, step: 0.05 } as const;

const HexColor = Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/));
const PngDataUrl = Schema.String.check(
  Schema.isMaxLength(64 * 1024),
  Schema.isPattern(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/),
);

/** How a favicon tile shows its favicon: `glyph` as a white mark, `art` as it is. */
const FaviconTileKind = Schema.Literals(["glyph", "art"]);
export type SprintFaviconTileKind = typeof FaviconTileKind.Type;

/** The owner's picks, which a regenerated tile keeps: a fill drawn as it is instead of being held
    to the theme's band, the mark's size as a multiple of its share, and the favicon's kind in place
    of the guessed one. */
export const SprintTileChoices = Schema.Struct({
  fill: Schema.optional(HexColor),
  markKind: Schema.optional(FaviconTileKind),
  markScale: Schema.optional(
    Schema.Number.check(
      Schema.isBetween({
        minimum: SPRINT_TILE_MARK_SCALE.min,
        maximum: SPRINT_TILE_MARK_SCALE.max,
      }),
    ),
  ),
});
export type SprintTileChoices = typeof SprintTileChoices.Type;

/** Whether the owner picked anything for a tile, or it is all automatic. */
export function hasSprintTileChoices(tile: SprintTileChoices): boolean {
  return tile.fill !== undefined || tile.markKind !== undefined || tile.markScale !== undefined;
}

/** A tile made from a favicon: `glyph` is a one-colour favicon as a white mark, `art` the
    favicon as it is. */
const FaviconTile = Schema.Struct({
  version: Schema.Number,
  kind: FaviconTileKind,
  /** The favicon's main colour, which the fill is drawn from; null has none (graphite). */
  color: Schema.NullOr(HexColor),
  ...SprintTileChoices.fields,
  image: PngDataUrl,
  /** The project whose favicon it was made from, and that favicon's revision. */
  source: Schema.Struct({ projectId: Schema.String, revision: Schema.String }),
});
/** No folder has a favicon. Clients draw the monogram live from the sprint's title, so a rename
    changes it everywhere. */
const MonogramTile = Schema.Struct({
  version: Schema.Number,
  kind: Schema.Literal("monogram"),
  ...SprintTileChoices.fields,
});

export const SprintTile = Schema.Union([FaviconTile, MonogramTile]);
export type SprintTile = typeof SprintTile.Type;
export type SprintFaviconTile = typeof FaviconTile.Type;

/** What a client draws: a favicon tile, or the monogram on a colour hashed from the title. */
export type SprintTileDrawn =
  | SprintFaviconTile
  | ({ readonly kind: "monogram"; readonly color: string } & SprintTileChoices);

/** A coordinator stores only choices here. Its artwork comes from the current repository. */
export function coordinatorTilePath(threadId: string) {
  return `${coordinatorFolderPath(threadId)}/${SPRINT_TILE_FILE}`;
}

const decodeChoices = Schema.decodeUnknownOption(Schema.fromJsonString(SprintTileChoices));

export function decodeSprintTileChoices(text: string | null): SprintTileChoices {
  const stored = text === null ? null : decodeChoices(text);
  return stored?._tag === "Some" ? stored.value : {};
}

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

/** Each theme holds every tile to one band so the set reads as one; yellows sit lighter, or they
    go muddy. Dark themes take the favicon's colour nearly as it is, flat (owner's Figma tile, kit
    node 671:12026, 2026-12-05). */
const BANDS = {
  light: { lightness: [0.55, 0.7], yellowLightness: [0.72, 0.8], chroma: [0.08, 0.17], ramp: 0.03 },
  dark: { lightness: [0.62, 0.72], yellowLightness: [0.72, 0.8], chroma: [0.08, 0.19], ramp: 0 },
} as const;

type SprintTileColored = { readonly color: string | null } & SprintTileChoices;

const within = (value: number, [low, high]: readonly [number, number]) =>
  Math.min(high, Math.max(low, value));

/** The fill's ends and the edge's highlight tint for a tile. The owner's fill is drawn as it is;
    a favicon's colour is held to the theme's band. */
function sprintTileColors(tile: SprintTileColored, scheme: SprintTileScheme) {
  const source = tile.fill ?? tile.color;
  if (source === null) {
    return { top: oklabToHex([0.4, 0, 0]), bottom: oklabToHex([0.34, 0, 0]), ink: "#ececec" };
  }
  const picked = tile.fill !== undefined;
  const base = hexToOklab(source);
  const band = BANDS[scheme];
  const h = oklabHue(base);
  const degrees = ((h * 180) / Math.PI + 360) % 360;
  const yellow = degrees > 60 && degrees < 115;
  const L = picked ? base[0] : within(base[0], yellow ? band.yellowLightness : band.lightness);
  const C = picked ? oklabChroma(base) : within(oklabChroma(base), band.chroma);
  return {
    top: oklabToHex(fromLch(L + band.ramp, picked ? C : C * 0.95, h)),
    bottom: oklabToHex(fromLch(L - band.ramp, picked ? C : C * 1.03, h)),
    ink: oklabToHex(fromLch(0.93, Math.min(C, 0.1), h)),
  };
}

/** The monogram tile: the sprint name's monogram on a colour hashed from it. */
export function sprintMonogramTile(name: string): SprintTileDrawn {
  let hash = 0;
  for (const glyph of name.normalize("NFKC").trim().toLocaleLowerCase("en-US")) {
    hash = (hash * 31 + (glyph.codePointAt(0) ?? 0)) % 360;
  }
  return { kind: "monogram", color: oklabToHex(fromLch(0.62, 0.13, (hash / 360) * Math.PI * 2)) };
}

/** Stands in for the read of a sprint with no folder yet: no file, and nothing to wait for. */
export const SPRINT_TILE_NO_FILE = Atom.make(
  AsyncResult.success<ProjectReadFileResult>({
    relativePath: SPRINT_TILE_FILE,
    contents: "",
    byteLength: 0,
    truncated: false,
    exists: false,
  }),
).pipe(Atom.withLabel("sprint-tile:none"));

/** The tile to draw from a read of `icon.json` (null while it loads): the stored favicon tile,
    else the monogram. */
export function sprintTileToDraw(
  file: ProjectReadFileResult | null,
  title: string,
): SprintTileDrawn {
  const stored =
    file === null || file.exists === false || file.truncated
      ? null
      : decodeSprintTile(file.contents);
  if (stored === null) return sprintMonogramTile(title);
  if (stored.kind !== "monogram") return stored;
  return {
    ...sprintMonogramTile(title),
    fill: stored.fill,
    markScale: stored.markScale,
    markKind: stored.markKind,
  };
}

function withAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** The light theme's glass edge, after the PR chip's (`--fork-pr-chip-edge`, ComposerShell.css):
    sharp highlights top and bottom, soft dark sides. */
function lightEdge(ink: string, px: (v: number) => string, u: number): string {
  return [
    `inset 0 ${px(1.5)} ${px(2)} -${px(1)} ${withAlpha(ink, 0.55)}`,
    `inset 0 ${px(5)} ${px(6)} -${px(5)} ${withAlpha(ink, 0.16)}`,
    `inset 0 -${px(1.5)} ${px(2)} -${px(1)} ${withAlpha(ink, 0.38)}`,
    `inset ${px(4)} 0 ${px(5)} -${px(4)} rgba(0, 0, 0, 0.14)`,
    `inset -${px(4)} 0 ${px(5)} -${px(4)} rgba(0, 0, 0, 0.14)`,
    `inset 0 0 0 ${Math.max(0.5, u).toFixed(2)}px ${withAlpha(ink, 0.1)}`,
  ].join(", ");
}

/** The dark theme's glass (owner's pick, 2026-12-05): soft light on the top and bottom edges, a
    faint white rim, and a tight dark shadow all the way round. The shadow is a hairline, so it stays
    0.75px at every size. */
function darkEdge(px: (v: number) => string): string {
  return [
    `inset 0 ${px(1)} ${px(1)} rgba(255, 255, 255, 0.45)`,
    `inset 0 ${px(-1)} ${px(1)} rgba(255, 255, 255, 0.25)`,
    `inset 0 0 0 ${px(1)} rgba(255, 255, 255, 0.08)`,
    "0 0 0.5px 0.75px rgba(0, 0, 0, 0.7)",
    `0 ${px(1)} ${px(1)} rgba(0, 0, 0, 0.25)`,
  ].join(", ");
}

/** The colour a share of the way to white, mixed in Oklab. */
const towardWhite = (hex: string, share: number): string => {
  const [L, a, b] = hexToOklab(hex);
  return oklabToHex([L + (1 - L) * share, a * (1 - share), b * (1 - share)]);
};

/** The dark theme's fill: the colour solid, a faint white lift at its top and bottom ends and a
    faint sheen across the top. It draws only the top colour; the light theme's ramp is its own. */
function darkFill(top: string): string {
  const lift = towardWhite(top, 0.03);
  const sheen =
    "radial-gradient(90% 55% at 50% 0%, rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0) 70%)";
  return `${sheen}, linear-gradient(180deg, ${lift}, ${top} 38%, ${top} 72%, ${lift})`;
}

/** The tile's corner radius in a theme at `height`, scaled from the 32px design. */
export function sprintTileRadius(scheme: SprintTileScheme, height: number): number {
  return (scheme === "dark" ? 10 : 7.2) * (height / 32);
}

/** The tile's fill, edge and corner radius in a theme, scaled from the 32px design, as CSS. CSS
    `box-shadow` syntax, which React Native's `boxShadow` also takes. */
export function sprintTileLook(
  tile: SprintTileColored,
  scheme: SprintTileScheme,
  height: number,
): { readonly background: string; readonly boxShadow: string; readonly borderRadius: number } {
  const { top, bottom, ink } = sprintTileColors(tile, scheme);
  const u = height / 32;
  const px = (v: number) => `${(v * u).toFixed(2)}px`;
  if (scheme === "dark") {
    return {
      background: darkFill(top),
      boxShadow: darkEdge(px),
      borderRadius: sprintTileRadius(scheme, height),
    };
  }
  return {
    background: `linear-gradient(180deg, ${top}, ${bottom})`,
    boxShadow: lightEdge(ink, px, u),
    borderRadius: sprintTileRadius(scheme, height),
  };
}

/** The mark's height over the tile's: its kind's share, times the owner's size. */
export function sprintTileMarkShare(tile: SprintTileDrawn): number {
  const share =
    tile.kind === "monogram" ? SPRINT_TILE_MONOGRAM_SHARE : SPRINT_TILE_MARK_SHARE[tile.kind];
  return share * (tile.markScale ?? 1);
}

/** A sprint card's status, as the web and iOS sidebars name it. */
export type SprintGridStatusKind =
  | "working"
  | "waiting"
  | "approval"
  | "input"
  | "request"
  | "limited"
  | "failed"
  | "woke"
  | "done"
  | "monitoring"
  | "connection";

/** The count or "!" a grid tile wears at its corner. */
export interface SprintGridPill {
  readonly kind: "pill";
  readonly text: string;
  readonly tone: "approval" | "failed";
}

/** What a sprint's grid tile wears for its status (fork-sprints-grid, no3y-projects-grid): a pill
    counting the threads that need you or marking a failure, the card's own status mark, or null
    for none. */
export function sprintGridBadge<Kind extends SprintGridStatusKind>(
  kind: Kind | null,
  count: number,
): SprintGridPill | { readonly kind: "mark"; readonly mark: Kind } | null {
  if (kind === null) return null;
  switch (kind) {
    case "approval":
    case "input":
    case "request":
    case "limited":
      return { kind: "pill", text: count > 9 ? "9+" : String(count), tone: "approval" };
    case "failed":
      return { kind: "pill", text: "!", tone: "failed" };
    case "working":
    case "waiting":
    case "done":
    case "woke":
    case "monitoring":
      return { kind: "mark", mark: kind };
    case "connection":
      return null;
  }
}

/** The rounded hole a grid tile's mask cuts under its corner indicator (fork-sprints-grid,
    no3y-projects-grid): the indicator's shape with `gap` all round, centred on `center` (from the
    tile's top-left), in a masked box that has `edge` of room around the tile for its shadow. */
export function sprintGridCutoutHole(input: {
  readonly center: { readonly x: number; readonly y: number };
  readonly shape: { readonly width: number; readonly height: number };
  readonly gap: number;
  readonly edge: number;
}): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rx: number;
} {
  const width = input.shape.width + input.gap * 2;
  const height = input.shape.height + input.gap * 2;
  return {
    x: input.edge + input.center.x - width / 2,
    y: input.edge + input.center.y - height / 2,
    width,
    height,
    rx: height / 2,
  };
}
