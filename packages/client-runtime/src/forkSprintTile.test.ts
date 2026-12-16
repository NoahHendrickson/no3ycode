import { describe, expect, it } from "vite-plus/test";

import {
  decodeSprintTile,
  decodeSprintTileChoices,
  SPRINT_TILE_VERSION,
  sprintMonogramTile,
  sprintTileLook,
  SPRINT_TILE_MARK_SHARE,
  sprintTileMarkShare,
  sprintTileToDraw,
} from "./forkSprintTile.ts";

const GLYPH = {
  version: SPRINT_TILE_VERSION,
  kind: "glyph",
  color: "#2f5bff",
  image: "data:image/png;base64,iVBORw0KGgo=",
  source: { projectId: "p-web", revision: "abc" },
} as const;

const read = (contents: string) => ({
  relativePath: "icon.json",
  exists: true,
  contents,
  byteLength: contents.length,
  truncated: false,
});

describe("sprint tile file", () => {
  it("reads only the coordinator's choices, leaving artwork to the repository", () => {
    const picks = { fill: "#15803d", markKind: "art", markScale: 1.05 };
    expect(decodeSprintTileChoices(JSON.stringify({ ...GLYPH, ...picks }))).toEqual(picks);
    expect(decodeSprintTileChoices('{"markScale":9}')).toEqual({});
    expect(decodeSprintTileChoices(null)).toEqual({});
  });

  it("round-trips both kinds and rejects other versions and shapes", () => {
    const monogram = { version: SPRINT_TILE_VERSION, kind: "monogram" };
    expect(decodeSprintTile(JSON.stringify(GLYPH))).toEqual(GLYPH);
    expect(decodeSprintTile(JSON.stringify(monogram))).toEqual(monogram);
    expect(decodeSprintTile(JSON.stringify({ ...GLYPH, version: SPRINT_TILE_VERSION + 1 }))).toBe(
      null,
    );
    const { source: _source, ...noSource } = GLYPH;
    expect(decodeSprintTile(JSON.stringify(noSource))).toBeNull();
    expect(decodeSprintTile("not json")).toBeNull();
    expect(decodeSprintTile(null)).toBeNull();
  });

  it("draws a stored favicon tile, and the title's monogram otherwise", () => {
    expect(sprintTileToDraw(read(JSON.stringify(GLYPH)), "Launch")).toEqual(GLYPH);
    const monogram = sprintMonogramTile("Launch");
    expect(sprintTileToDraw(null, "Launch")).toEqual(monogram);
    expect(
      sprintTileToDraw(
        read(JSON.stringify({ version: SPRINT_TILE_VERSION, kind: "monogram" })),
        "Launch",
      ),
    ).toEqual(monogram);
    expect(sprintTileToDraw(read("{"), "Launch")).toEqual(monogram);
  });

  it("colours a name the same way every time, and each theme its own way", () => {
    expect(sprintMonogramTile("crisp")).toEqual(sprintMonogramTile("crisp"));
    const tile = sprintMonogramTile("crisp");
    const light = sprintTileLook(tile, "light", 16);
    const dark = sprintTileLook(tile, "dark", 16);
    expect(light.background).not.toBe(dark.background);
    // Dark glass: a faint rim and a hairline shadow all the way round.
    expect(dark.boxShadow).toContain("inset 0 0 0 0.50px rgba(255, 255, 255, 0.08)");
    expect(dark.boxShadow).toContain("0 0 0.5px 0.75px rgba(0, 0, 0, 0.7)");
    expect(sprintTileLook({ color: null }, "dark", 16).background).toMatch(/^radial-gradient/);
  });

  it("draws a hand-picked fill's own colour, past the theme's band", () => {
    const dark = sprintTileLook({ color: "#2a93ad", fill: "#102a4c" }, "dark", 16);
    expect(dark.background).toContain(", #102a4c 38%, #102a4c 72%,");
    const banded = sprintTileLook({ color: "#102a4c" }, "dark", 16);
    expect(banded.background).not.toBe(dark.background);
  });

  it("keeps the owner's mark size on every kind, within its range", () => {
    expect(sprintTileMarkShare(GLYPH)).toBe(SPRINT_TILE_MARK_SHARE.glyph);
    const bigger = { ...GLYPH, markScale: 1.2 };
    expect(decodeSprintTile(JSON.stringify(bigger))).toEqual(bigger);
    expect(sprintTileMarkShare(bigger)).toBeCloseTo(SPRINT_TILE_MARK_SHARE.glyph * 1.2);
    expect(decodeSprintTile(JSON.stringify({ ...GLYPH, markScale: 2 }))).toBeNull();
    const monogram = { version: SPRINT_TILE_VERSION, kind: "monogram", markScale: 0.8 };
    expect(sprintTileToDraw(read(JSON.stringify(monogram)), "Launch").markScale).toBe(0.8);
  });
});
