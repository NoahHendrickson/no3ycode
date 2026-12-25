/** Each folder's tile, live, as the Mac draws it — see
    `.fork/customizations.yaml#no3y-thread-grouping`. */
import { fromBase64, toBase64 } from "@exodus/bytes/base64.js";
import { createFolderTileAtom, folderProjects } from "@t3tools/client-runtime/fork-folder-tile";
import {
  SPRINT_TILE_VERSION,
  type SprintFaviconTile,
  type SprintTileChoices,
  sprintTileColor,
} from "@t3tools/client-runtime/fork-sprint-tile";
import {
  enlargeTilePixels,
  readTileArt,
  tileArtPixels,
  type TilePixels,
} from "@t3tools/client-runtime/fork-tile-art";
import {
  isProjectFaviconFallbackUrl,
  projectFaviconRevision,
} from "@t3tools/shared/projectFavicon";
import * as Atom from "effect/reactivity/Atom";
import { convertIndexedToRgb, decode, encode, hasPngSignature } from "fast-png";

import { assetEnvironment } from "../src/state/assets";
import { environmentSession } from "../src/state/session";
import { environmentThreadShells } from "../src/state/threads";
import { no3ySprintTileFileAtom } from "./no3ySprintTileFile";

/** The longest side favicons are read and kept at. The Mac reads them at 256, which takes the
    phone's JavaScript four times as long; under 128 the white or original guess starts to differ. */
const TILE_IMAGE_SIZE = 128;
/** At or under this size a favicon is pixel art, as on the Mac. */
const PIXEL_ART_MAX = 48;

function pngPixels(png: Uint8Array): TilePixels {
  const { width, height, channels, depth, data: samples, palette } = decode(png);
  if (palette) throw new Error("Indexed PNGs are not read.");
  const shift = depth === 16 ? 8 : 0;
  const colors = channels >= 3 ? 3 : 1;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const at = i * channels;
    for (let c = 0; c < 3; c++) data[i * 4 + c] = samples[at + (colors === 3 ? c : 0)]! >> shift;
    data[i * 4 + 3] = channels > colors ? samples[at + colors]! >> shift : 255;
  }
  return { width, height, data };
}

/** The favicon as iOS reads it correctly: its decoder darkens the soft edges of a PNG whose palette
    is under 8 bits, so that one is handed over as RGBA. */
async function readableFavicon(uri: string): Promise<string> {
  const png = new Uint8Array(await (await fetch(uri)).arrayBuffer());
  const [depth, colorType] = [png[24], png[25]];
  if (!hasPngSignature(png) || colorType !== 3 || depth === 8) return uri;
  const image = decode(png);
  const { width, height } = image;
  const data = convertIndexedToRgb(image);
  const channels = data.length / (width * height);
  return `data:image/png;base64,${toBase64(encode({ width, height, data, channels, depth: 8 }))}`;
}

/** The favicon's pixels, whatever its format: iOS decodes it and hands it back as a PNG. */
async function faviconPixels(uri: string): Promise<TilePixels> {
  const [{ Image }, { ImageManipulator, SaveFormat }, { File }] = await Promise.all([
    import("expo-image"),
    import("expo-image-manipulator"),
    import("expo-file-system"),
  ]);
  const loaded = await Image.loadAsync(
    { uri: await readableFavicon(uri) },
    { maxWidth: TILE_IMAGE_SIZE, maxHeight: TILE_IMAGE_SIZE },
  );
  const context = ImageManipulator.manipulate(loaded);
  try {
    // An SVG comes back at the screen's scale, over the size asked for. A small image keeps its
    // size, but is redrawn too: untouched, it can save as the palette PNG it came from.
    const longest = Math.max(loaded.width, loaded.height);
    const size = Math.min(longest * loaded.scale, TILE_IMAGE_SIZE);
    context.resize(loaded.width === longest ? { width: size } : { height: size });
    const rendered = await context.renderAsync();
    try {
      const saved = await rendered.saveAsync({ format: SaveFormat.PNG, base64: true });
      new File(saved.uri).delete();
      return pngPixels(fromBase64(saved.base64!));
    } finally {
      rendered.release();
    }
  } finally {
    context.release();
    loaded.release();
  }
}

async function makeTile(
  projectId: string,
  url: string,
  markKind: SprintTileChoices["markKind"],
): Promise<SprintFaviconTile | null> {
  if (isProjectFaviconFallbackUrl(url)) return null;
  const read = await faviconPixels(url);
  const pixels =
    Math.max(read.width, read.height) <= PIXEL_ART_MAX
      ? enlargeTilePixels(read, TILE_IMAGE_SIZE)
      : read;
  const art = readTileArt(pixels, markKind);
  const image = tileArtPixels(art, pixels);
  if (art.kind === "empty" || image === null) return null;
  return {
    version: SPRINT_TILE_VERSION,
    kind: art.kind,
    color: sprintTileColor(art.base),
    image: `data:image/png;base64,${toBase64(encode({ ...image, channels: 4, depth: 8 }))}`,
    source: { projectId, revision: projectFaviconRevision(url) },
  };
}

/** Looks up a folder's projects, once for every header. */
export const no3yFolderProjectsAtom = Atom.make((get) =>
  folderProjects(get(environmentThreadShells.threadShellsAtom)),
);

export const no3yFolderTileAtom = createFolderTileAtom({
  connectionAtom: environmentSession.preparedConnectionValueAtom,
  iconAssetAtom: ({ environmentId, cwd, faviconPath }) =>
    assetEnvironment.createUrl({
      environmentId,
      input: {
        resource: { _tag: "project-favicon", cwd, ...(faviconPath ? { path: faviconPath } : {}) },
      },
    }),
  tileFileAtom: no3ySprintTileFileAtom,
  makeTile,
});
