/**
 * Reading a favicon's pixels for its sprint tile — see `.fork/customizations.yaml#fork-sprint-tiles`.
 * Pure: it takes RGBA pixels and says what the tile shows, so it runs the same in tests.
 */
import {
  type Oklab,
  oklabChroma,
  oklabHue,
  rgbToOklab,
} from "@t3tools/client-runtime/fork-sprint-tile";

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

const distance = (p: Oklab, q: Oklab) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

interface Cluster {
  readonly share: number;
  readonly lab: Oklab;
}

/** What the tile draws from these pixels. A colour field the favicon sits on (its own tile or
    disc) melts away and what is left is the white mark; a one-colour logo keeps its outline; art
    with many hues, or a full square with no flat edge, is shown as it is. */
export function readTileArt(pixels: TilePixels): TileArt {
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
  // white shape. Two clusters close together are one colour split by the clustering grid.
  const markColors = significant.filter(
    (c) => field === undefined || distance(c.lab, field.lab) > 0.1,
  );
  const toned = markColors.some((c, i) =>
    markColors.slice(i + 1).some((d) => distance(c.lab, d.lab) > 0.1),
  );
  const busy =
    toned ||
    (ownTile && !flatEdge && significant.length >= 3) ||
    hueGroups.size >= 4 ||
    (list.length > 60 && significant.reduce((sum, c) => sum + c.share, 0) < 0.6);

  // The tile's colour: the field's when it has one, else the most colourful sizeable cluster.
  const base =
    field !== undefined && oklabChroma(field.lab) > 0.05
      ? field.lab
      : ([...chromatic].sort(
          (p, q) => q.share * oklabChroma(q.lab) - p.share * oklabChroma(p.lab),
        )[0]?.lab ?? null);

  if (busy) return { kind: "art", base, ownTile };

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
