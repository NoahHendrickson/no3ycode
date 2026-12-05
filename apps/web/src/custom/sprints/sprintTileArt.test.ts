import {
  decodeSprintTile,
  SPRINT_TILE_VERSION,
  sprintMonogramTile,
  sprintOtherProjectIds,
  sprintTileLook,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { describe, expect, it } from "vite-plus/test";

import { maskBounds, readTileArt, type TilePixels } from "./sprintTileArt";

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
});

describe("sprint tile file", () => {
  it("round-trips a tile and rejects other versions", () => {
    const tile = sprintMonogramTile("Launch week");
    expect(decodeSprintTile(JSON.stringify(tile))).toEqual(tile);
    expect(decodeSprintTile(JSON.stringify({ ...tile, version: SPRINT_TILE_VERSION + 1 }))).toBe(
      null,
    );
    expect(decodeSprintTile("not json")).toBeNull();
    expect(decodeSprintTile(null)).toBeNull();
  });

  it("colours a name the same way every time, vivid in light themes and muted in dark", () => {
    expect(sprintMonogramTile("crisp")).toEqual(sprintMonogramTile("crisp"));
    const tile = sprintMonogramTile("crisp");
    expect(sprintTileLook(tile, "light", 16).background).not.toBe(
      sprintTileLook(tile, "dark", 16).background,
    );
    expect(sprintTileLook({ color: null }, "dark", 16).background).toMatch(/^linear-gradient/);
  });

  it("reads the other projects' ids from PROJECTS.md in order", () => {
    const file = "# Other projects\n\n- Web (id `p-web`, at `/a`)\n- API (id `p-api`, at `/b`)\n";
    expect(sprintOtherProjectIds(file)).toEqual(["p-web", "p-api"]);
    expect(sprintOtherProjectIds("None.")).toEqual([]);
  });
});
