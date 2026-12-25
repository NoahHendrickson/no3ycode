/**
 * Reading a favicon's pixels for its sprint tile — see `.fork/customizations.yaml#fork-sprint-tiles`.
 * Pure: it takes RGBA pixels and says what the tile shows, so web and iOS make the same tile.
 */
import {
  isProjectFaviconFallbackUrl,
  projectFaviconRevision,
} from "@t3tools/shared/projectFavicon";

import {
  type Oklab,
  oklabChroma,
  oklabHue,
  rgbToOklab,
  SPRINT_TILE_VERSION,
  type SprintFaviconTile,
  type SprintFaviconTileKind,
  sprintTileColor,
} from "./forkSprintTile.ts";

export interface TilePixels {
  readonly width: number;
  readonly height: number;
  /** RGBA, row by row, as ImageData holds it. */
  readonly data: Uint8ClampedArray;
}

export type TileArt =
  /** A white mark: `mask` is its opacity per pixel. */
  | { readonly kind: "glyph"; readonly mask: Float32Array; readonly base: Oklab | null }
  /** The favicon as it is (multicolour art, pictures, patterns). `ownTile`: it fills a square. */
  | { readonly kind: "art"; readonly base: Oklab | null; readonly ownTile: boolean }
  /** Nothing drawn. */
  | { readonly kind: "empty" };

/** At or under this size a favicon image is pixel art: it scales without smoothing. */
export const TILE_PIXEL_ART_MAX = 48;

const distance = (p: Oklab, q: Oklab) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Oklab distance past which two colours read as different ones, not one colour's shades. */
const DISTINCT_COLOR = 0.1;
/** How far, in sRGB units, an anti-aliased edge sits off the straight line between its two
    colours: icons blend in sRGB, so only rounding and clustering move it. */
const BLEND_SLACK = 10;
const HUE_SPREAD = 0.9;

const toRgb = (lab: Oklab) => {
  const value = Number.parseInt(sprintTileColor(lab)!.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255] as const;
};

/** Whether `p` is a mix of `a` and `b` in sRGB, as an anti-aliased edge between them is. */
function isBlend(p: Oklab, a: Oklab, b: Oklab): boolean {
  const [P, A, B] = [toRgb(p), toRgb(a), toRgb(b)];
  const ab = [B[0] - A[0], B[1] - A[1], B[2] - A[2]] as const;
  const ap = [P[0] - A[0], P[1] - A[1], P[2] - A[2]] as const;
  const length = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const t = length === 0 ? 0 : (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / length;
  if (t <= 0 || t >= 1) return false;
  return Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]) < BLEND_SLACK;
}

interface Cluster {
  readonly share: number;
  readonly lab: Oklab;
}

/** What the tile draws from these pixels. A colour field the favicon sits on (its own tile or
    disc) melts away and what is left is the white mark; a one-colour logo keeps its outline; art
    with many hues, or a full square with no flat edge, is shown as it is. The owner's `markKind`
    overrides the guess. */
export function readTileArt(pixels: TilePixels, markKind?: SprintFaviconTileKind): TileArt {
  const { width, height, data } = pixels;
  const n = width * height;
  const labs: Array<Oklab | undefined> = Array.from({ length: n });
  const alpha = new Float32Array(n);
  const clusters = new Map<string, { n: number; sum: [number, number, number] }>();
  let ink = 0;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3]! / 255;
    alpha[i] = a;
    if (a === 0) continue;
    const lab = rgbToOklab(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
    labs[i] = lab;
    if (a < 0.5) continue;
    ink++;
    const x = i % width;
    const y = Math.floor(i / width);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
    const key = `${Math.round(lab[0] / 0.06)},${Math.round(lab[1] / 0.04)},${Math.round(lab[2] / 0.04)}`;
    const cluster = clusters.get(key) ?? { n: 0, sum: [0, 0, 0] };
    cluster.n++;
    cluster.sum[0] += lab[0];
    cluster.sum[1] += lab[1];
    cluster.sum[2] += lab[2];
    clusters.set(key, cluster);
  }
  if (ink === 0) return { kind: "empty" };

  const list: Cluster[] = [...clusters.values()]
    .map((c) => ({
      share: c.n / ink,
      lab: [c.sum[0] / c.n, c.sum[1] / c.n, c.sum[2] / c.n] as const,
    }))
    .sort((p, q) => q.share - p.share);
  const significant = list.filter((c) => c.share > 0.04);
  let field: Cluster | undefined = list[0];

  // A favicon that fills its box is its own tile; its field is the edge's colour, when flat.
  const ownTile = ink / ((x1 - x0 + 1) * (y1 - y0 + 1)) > 0.85;
  let flatEdge = false;
  if (ownTile) {
    const ring = Math.max(2, Math.round((x1 - x0) * 0.06));
    const inset = Math.round((x1 - x0) * 0.08);
    const edge: Oklab[] = [];
    for (let i = 0; i < n; i++) {
      if (alpha[i]! < 0.9) continue;
      const x = i % width;
      const y = Math.floor(i / width);
      const d = Math.min(x - x0, x1 - x, y - y0, y1 - y);
      if (d >= inset && d < inset + ring) edge.push(labs[i]!);
    }
    if (edge.length > 0) {
      const mean: Oklab = [
        edge.reduce((sum, lab) => sum + lab[0], 0) / edge.length,
        edge.reduce((sum, lab) => sum + lab[1], 0) / edge.length,
        edge.reduce((sum, lab) => sum + lab[2], 0) / edge.length,
      ];
      const spread = edge.reduce((sum, lab) => sum + distance(lab, mean), 0) / edge.length;
      if (spread < 0.06) {
        field = { share: 1, lab: mean };
        flatEdge = true;
      }
    }
  }

  const chromatic = significant.filter((c) => oklabChroma(c.lab) > 0.05);
  const hueGroups = new Set(
    chromatic.map((c) => Math.round((oklabHue(c.lab) + Math.PI) / (Math.PI / 4))),
  );
  // A mark with two or more colours of its own (tones of one hue count) would lose them as one
  // white shape. `field` is the commonest colour even with no background, so a transparent logo
  // needs three. Clusters close together are one colour split by the clustering grid; an edge
  // blend between the field and a mark colour is not a colour of its own.
  const apart = significant.filter(
    (c) => field === undefined || distance(c.lab, field.lab) > DISTINCT_COLOR,
  );
  const markColors = apart.filter(
    (c) => field === undefined || !apart.some((k) => k !== c && isBlend(c.lab, field.lab, k.lab)),
  );
  const toned = markColors.some((c, i) =>
    markColors.slice(i + 1).some((d) => distance(c.lab, d.lab) > DISTINCT_COLOR),
  );
  // A gradient's colours point several ways round the hue wheel, so their chroma-weighted hues
  // cancel out however thinly each is spread. Only read on a neutral field (or none), and only over
  // coloured clusters: a mark's shadows and edges then keep its hue or carry next to none.
  const mark =
    field === undefined || oklabChroma(field.lab) <= 0.05
      ? list.filter((c) => field === undefined || distance(c.lab, field.lab) > DISTINCT_COLOR)
      : [];
  const markHues = mark.filter((c) => oklabChroma(c.lab) > 0.05);
  const markSum = (clusters: readonly Cluster[], value: (c: Cluster) => number) =>
    clusters.reduce((total, c) => total + c.share * value(c), 0);
  const markChroma = markSum(markHues, (c) => oklabChroma(c.lab));
  const manyHues =
    markChroma > 0.05 * markSum(mark, () => 1) &&
    Math.hypot(
      markSum(markHues, (c) => c.lab[1]),
      markSum(markHues, (c) => c.lab[2]),
    ) <
      HUE_SPREAD * markChroma;
  const busy =
    toned ||
    (ownTile && !flatEdge && significant.length >= 3) ||
    hueGroups.size >= 4 ||
    (list.length > 60 && significant.reduce((sum, c) => sum + c.share, 0) < 0.6) ||
    manyHues;

  // The tile's colour: the field's when it has one, else the most colourful sizeable cluster.
  const base =
    field !== undefined && oklabChroma(field.lab) > 0.05
      ? field.lab
      : ([...chromatic].sort(
          (p, q) => q.share * oklabChroma(q.lab) - p.share * oklabChroma(p.lab),
        )[0]?.lab ?? null);

  const kind = markKind ?? (busy ? "art" : "glyph");
  if (kind === "art") return { kind: "art", base, ownTile };

  if (field !== undefined && field.share > 0.3) {
    const melted = new Float32Array(n);
    let left = 0;
    const [from, to] = ownTile ? [0.1, 0.2] : [0.07, 0.16];
    for (let i = 0; i < n; i++) {
      const lab = labs[i];
      if (lab === undefined) continue;
      melted[i] = alpha[i]! * smoothstep(from, to, distance(lab, field.lab));
      left += melted[i]!;
    }
    if (left / ink > 0.03) return { kind: "glyph", mask: melted, base };
  }
  return { kind: "glyph", mask: alpha, base };
}

/** The box holding a mask's visible pixels, or null when there are none. */
export function maskBounds(mask: Float32Array, width: number) {
  const height = mask.length / width;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]! <= 0.12) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** `pixels` enlarged a whole number of times to fit `size`, each pixel kept a hard square. */
export function enlargeTilePixels(pixels: TilePixels, size: number): TilePixels {
  const times = Math.floor(size / Math.max(pixels.width, pixels.height));
  if (times <= 1) return pixels;
  const width = pixels.width * times;
  const height = pixels.height * times;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (Math.floor(y / times) * pixels.width + Math.floor(x / times)) * 4;
      const to = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) data[to + c] = pixels.data[from + c]!;
    }
  }
  return { width, height, data };
}

/** The image a tile shows for `art`, read from `pixels`: a white mark cropped to what it covers,
    or the favicon as it is, with rounded corners when it fills a square. For a client with no
    canvas; the web client draws the same from the favicon itself. */
export function tileArtPixels(art: TileArt, pixels: TilePixels): TilePixels | null {
  if (art.kind === "empty") return null;
  if (art.kind === "glyph") {
    const bounds = maskBounds(art.mask, pixels.width);
    if (bounds === null) return null;
    const { width, height } = bounds;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const from = (y + bounds.y) * pixels.width + x + bounds.x;
        data[(y * width + x) * 4 + 3] = 255 * art.mask[from]!;
      }
    }
    return { width, height, data };
  }
  if (!art.ownTile) return pixels;
  const { width, height } = pixels;
  const data = new Uint8ClampedArray(pixels.data);
  const radius = Math.min(width, height) * 0.2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = Math.max(radius - x - 0.5, x + 0.5 - (width - radius), 0);
      const dy = Math.max(radius - y - 0.5, y + 0.5 - (height - radius), 0);
      const inside = Math.min(1, Math.max(0, radius - Math.hypot(dx, dy) + 0.5));
      data[(y * width + x) * 4 + 3]! *= inside;
    }
  }
  return { width, height, data };
}

/** The favicon at `url` as a tile, made as `markKind` when the owner picked one, or null when it
    shows nothing usable. The client reads the image and draws what the tile stores, since only it
    can decode and encode one. Throws when the favicon cannot be read. */
export async function faviconTile<Favicon extends { readonly pixels: TilePixels }>(
  client: {
    readonly read: (url: string) => Promise<Favicon>;
    /** The art as a PNG data URL, null when there is nothing to draw. */
    readonly encode: (
      art: Exclude<TileArt, { readonly kind: "empty" }>,
      favicon: Favicon,
    ) => string | null;
  },
  projectId: string,
  url: string,
  markKind: SprintFaviconTileKind | undefined,
): Promise<SprintFaviconTile | null> {
  if (isProjectFaviconFallbackUrl(url)) return null;
  const favicon = await client.read(url);
  const art = readTileArt(favicon.pixels, markKind);
  const image = art.kind === "empty" ? null : client.encode(art, favicon);
  if (art.kind === "empty" || image === null) return null;
  return {
    version: SPRINT_TILE_VERSION,
    kind: art.kind,
    color: sprintTileColor(art.base),
    image,
    source: { projectId, revision: projectFaviconRevision(url) },
  };
}
