import { describe, expect, it } from "vite-plus/test";

import {
  decodeSprintTile,
  SPRINT_TILE_VERSION,
  sprintMonogramTile,
  sprintTileLook,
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
    expect(dark.boxShadow).toContain("#000000");
    expect(sprintTileLook({ color: null }, "dark", 16).background).toMatch(/^linear-gradient/);
  });
});
