import { describe, expect, it } from "vite-plus/test";

import {
  enlargeTilePixels,
  maskBounds,
  readTileArt,
  tileArtPixels,
  type TilePixels,
} from "./forkTileArt.ts";

type Rgba = readonly [number, number, number, number];
const CLEAR: Rgba = [0, 0, 0, 0];

/** A size×size image, each pixel coloured by `paint`. */
function image(size: number, paint: (x: number, y: number) => Rgba): TilePixels {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) data.set(paint(x, y), (y * size + x) * 4);
  }
  return { width: size, height: size, data };
}

const inBox = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) =>
  x >= x0 && x < x1 && y >= y0 && y < y1;

describe("readTileArt", () => {
  it("melts a coloured tile away and keeps the white mark on it", () => {
    const blue: Rgba = [47, 91, 255, 255];
    const art = readTileArt(
      image(32, (x, y) => (inBox(x, y, 12, 12, 20, 20) ? [255, 255, 255, 255] : blue)),
    );
    expect(art.kind).toBe("glyph");
    if (art.kind !== "glyph") return;
    expect(art.base).not.toBeNull();
    expect(maskBounds(art.mask, 32)).toEqual({ x: 12, y: 12, width: 8, height: 8 });
  });

  it("keeps a white mark with a faint sheen as one mark", () => {
    const blue: Rgba = [47, 91, 255, 255];
    const art = readTileArt(
      image(32, (x, y) =>
        inBox(x, y, 10, 10, 22, 22) ? (y < 16 ? [255, 255, 255, 255] : [247, 247, 247, 255]) : blue,
      ),
    );
    expect(art.kind).toBe("glyph");
  });

  it("keeps a 16px white mark's anti-aliased edge out of its colours", () => {
    // A white ring with 4×4 supersampled edges on a blue tile, read at 16× without smoothing as
    // tiles read pixel art, so each edge blend is its own sizeable colour.
    const blue: Rgba = [47, 91, 255, 255];
    const coverage = (x: number, y: number) => {
      let inside = 0;
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const r = Math.hypot(x + (sx + 0.5) / 4 - 8, y + (sy + 0.5) / 4 - 8);
          if (r >= 2.5 && r <= 4.5) inside++;
        }
      }
      return inside / 16;
    };
    const art = readTileArt(
      image(256, (x, y) => {
        const t = coverage(Math.floor(x / 16), Math.floor(y / 16));
        const mix = (v: number) => Math.round(v + (255 - v) * t);
        return [mix(blue[0]), mix(blue[1]), mix(blue[2]), 255];
      }),
    );
    expect(art.kind).toBe("glyph");
  });

  // Fading from 80% black over 12px, offset 6px; or solid black, offset 4px.
  const soft = (d: number) => 0.8 * Math.max(0, 1 - d / 12);
  const hard = (d: number) => (d === 0 ? 1 : 0);
  it.each([
    ["a white mark with a soft", soft, 6, [255, 255, 255, 255], [47, 91, 255]],
    ["a white mark with a hard", hard, 4, [255, 255, 255, 255], [47, 91, 255]],
    // The field is near-neutral, so its shadow keeps a trace of its blue.
    ["an amber mark with a soft", soft, 6, [245, 158, 11, 255], [219, 234, 254]],
  ] as const)("keeps %s drop shadow as one mark", (_, dark, offset, mark, field) => {
    const art = readTileArt(
      image(128, (x, y) => {
        if (inBox(x, y, 44, 44, 84, 84)) return mark;
        const [x0, x1] = [44 + offset, 83 + offset];
        const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(x0 - y, 0, y - x1));
        const shade = 1 - dark(d);
        return [
          Math.round(field[0] * shade),
          Math.round(field[1] * shade),
          Math.round(field[2] * shade),
          255,
        ];
      }),
    );
    expect(art.kind).toBe("glyph");
  });

  it.each([
    ["white on blue", [255, 255, 255], [47, 91, 255], 4],
    ["orange on blue", [255, 80, 40], [47, 91, 255], 4],
    ["small yellow on purple", [255, 255, 0], [80, 0, 255], 2],
  ])("keeps a 16px %s mark's shadow out of its colours", (_, mark, field, radius) => {
    // A disc with a black shadow 1px down and right on its tile, 4×4 supersampled, read at 16×
    // without smoothing: where the two meet is a sizeable block of its own.
    const pixel = (x: number, y: number): Rgba => {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const [px, py] = [x + (sx + 0.5) / 4, y + (sy + 0.5) / 4];
          const color =
            Math.hypot(px - 8, py - 8) <= radius
              ? mark
              : Math.hypot(px - 9, py - 9) <= radius
                ? [0, 0, 0]
                : field;
          for (let i = 0; i < 3; i++) sum[i]! += color[i]!;
        }
      }
      return [Math.round(sum[0]! / 16), Math.round(sum[1]! / 16), Math.round(sum[2]! / 16), 255];
    };
    const art = readTileArt(image(256, (x, y) => pixel(Math.floor(x / 16), Math.floor(y / 16))));
    expect(art.kind).toBe("glyph");
  });

  it.each([
    ["ring on blue", [47, 91, 255], 3, 0],
    ["ring on purple", [80, 0, 255], 3, 0],
    ["disc on purple", [80, 0, 255], 0, 0],
    ["ring with a black shadow on purple", [80, 0, 255], 3.2, 1],
  ])("keeps a 16px yellow %s as one mark", (_, field, inner, shadow) => {
    // The edge between complementary colours runs through other hues; 4×4 supersampled, read at
    // 16× without smoothing.
    const inRing = (x: number, y: number) => {
      const r = Math.hypot(x - 8, y - 8);
      return r >= inner && r <= 4;
    };
    const pixel = (x: number, y: number): Rgba => {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const [px, py] = [x + (sx + 0.5) / 4, y + (sy + 0.5) / 4];
          const color = inRing(px, py)
            ? [255, 255, 0]
            : shadow > 0 && inRing(px - shadow, py - shadow)
              ? [0, 0, 0]
              : field;
          for (let i = 0; i < 3; i++) sum[i]! += color[i]!;
        }
      }
      return [Math.round(sum[0]! / 16), Math.round(sum[1]! / 16), Math.round(sum[2]! / 16), 255];
    };
    const art = readTileArt(image(256, (x, y) => pixel(Math.floor(x / 16), Math.floor(y / 16))));
    expect(art.kind).toBe("glyph");
  });

  it("keeps a one-colour logo's outline", () => {
    const art = readTileArt(
      image(32, (x, y) => (inBox(x, y, 8, 10, 24, 22) ? [230, 80, 40, 255] : CLEAR)),
    );
    expect(art.kind).toBe("glyph");
    if (art.kind !== "glyph") return;
    expect(maskBounds(art.mask, 32)).toEqual({ x: 8, y: 10, width: 16, height: 12 });
  });

  it("shows multicolour art as it is", () => {
    const hues: Rgba[] = [
      [220, 40, 40, 255],
      [40, 180, 60, 255],
      [40, 80, 220, 255],
      [240, 200, 30, 255],
    ];
    const art = readTileArt(
      image(32, (x, y) =>
        inBox(x, y, 4, 4, 28, 28) ? hues[(x < 16 ? 0 : 1) + (y < 16 ? 0 : 2)]! : CLEAR,
      ),
    );
    expect(art.kind).toBe("art");
  });

  it("shows art in several tones of one hue as it is, not as a white mark", () => {
    // D2 Conflux's 16×16 Oracle favicon, read at 16× without smoothing as tiles read pixel art.
    const rows = [
      ".......a........",
      ".......a.a......",
      ".......a.a......",
      ".....a.c.a......",
      "...a.a.c.a......",
      "...a.aabaa.a....",
      "...a.c.b.c.a....",
      "..aacbbwbbca....",
      "...a.bwwwb.a....",
      "accbbwwwwwbbc...",
      "...a.bwwwb.a....",
      "...acbbwbbcaaaa.",
      "...a.c.b.c.a....",
      ".....a.b.a.a....",
      ".....a.c...a....",
      ".......c...a....",
    ];
    const tones: Record<string, Rgba> = {
      a: [42, 147, 173, 255],
      c: [95, 214, 232, 255],
      b: [180, 243, 249, 255],
      w: [255, 255, 255, 255],
    };
    const art = readTileArt(
      image(256, (x, y) => tones[rows[Math.floor(y / 16)]![Math.floor(x / 16)]!] ?? CLEAR),
    );
    expect(art.kind).toBe("art");
  });

  it.each([
    ["square", () => true],
    ["disc", (r: number) => r <= 64],
  ])("shows a gradient mark on a dark %s as it is", (_, inField) => {
    // A ring, its colour running blue to pink to orange across it, on a dark app-icon square or a
    // disc: each band of the gradient is a sliver of the whole image.
    const stops: Rgba[] = [
      [42, 134, 255, 255],
      [228, 129, 248, 255],
      [245, 177, 61, 255],
    ];
    const gradient = (t: number): Rgba => {
      const [a, b, u] = t < 0.5 ? [stops[0]!, stops[1]!, t * 2] : [stops[1]!, stops[2]!, t * 2 - 1];
      const mix = (i: number) => Math.round(a[i]! + (b[i]! - a[i]!) * u);
      return [mix(0), mix(1), mix(2), 255];
    };
    const art = readTileArt(
      image(128, (x, y) => {
        const r = Math.hypot(x + 0.5 - 64, y + 0.5 - 64);
        if (r >= 30 && r <= 44) return gradient((x - 20) / 88);
        return inField(r) ? [28, 28, 28, 255] : CLEAR;
      }),
    );
    expect(art.kind).toBe("art");
  });

  it("gives a black-and-white logo no colour, which the tile draws graphite", () => {
    const art = readTileArt(
      image(32, (x, y) => (inBox(x, y, 10, 10, 22, 22) ? [255, 255, 255, 255] : [14, 14, 17, 255])),
    );
    expect(art.kind).toBe("glyph");
    if (art.kind === "glyph") expect(art.base).toBeNull();
  });

  it("reads an empty image as empty", () => {
    expect(readTileArt(image(8, () => CLEAR)).kind).toBe("empty");
  });

  it("makes the kind the owner picked over the guess", () => {
    const blue: Rgba = [47, 91, 255, 255];
    const mark = image(32, (x, y) => (inBox(x, y, 12, 12, 20, 20) ? [255, 255, 255, 255] : blue));
    expect(readTileArt(mark, "art")).toMatchObject({ kind: "art", ownTile: true });

    const hues: Rgba[] = [
      [220, 40, 40, 255],
      [40, 180, 60, 255],
      [40, 80, 220, 255],
      [240, 200, 30, 255],
    ];
    const art = readTileArt(
      image(32, (x, y) =>
        inBox(x, y, 4, 4, 28, 28) ? hues[(x < 16 ? 0 : 1) + (y < 16 ? 0 : 2)]! : CLEAR,
      ),
      "glyph",
    );
    expect(art.kind).toBe("glyph");
    if (art.kind === "glyph") {
      expect(maskBounds(art.mask, 32)).toEqual({ x: 4, y: 4, width: 24, height: 24 });
    }
  });
});

describe("tileArtPixels", () => {
  const alphaAt = (pixels: TilePixels, x: number, y: number) =>
    pixels.data[(y * pixels.width + x) * 4 + 3];

  it("crops a mark to what it covers, in white", () => {
    const pixels = image(32, (x, y) =>
      inBox(x, y, 12, 8, 20, 24) ? [255, 200, 0, 255] : [47, 91, 255, 255],
    );
    const mark = tileArtPixels(readTileArt(pixels, "glyph"), pixels)!;
    expect([mark.width, mark.height]).toEqual([8, 16]);
    expect([...mark.data.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
  });

  it("rounds artwork that fills a square, and leaves its colours", () => {
    const pixels = enlargeTilePixels(
      image(16, () => [47, 91, 255, 255]),
      40,
    );
    expect(pixels.width).toBe(32);
    const art = tileArtPixels(readTileArt(pixels, "art"), pixels)!;
    expect(alphaAt(art, 0, 0)).toBe(0);
    expect(alphaAt(art, 0, 16)).toBe(255);
    expect([...art.data.subarray(0, 3)]).toEqual([47, 91, 255]);
  });
});
