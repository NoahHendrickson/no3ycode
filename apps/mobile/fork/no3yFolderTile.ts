/** Each folder's tile, live, as the Mac draws it — see
    `.fork/customizations.yaml#no3y-thread-grouping`. */
import { fromBase64, toBase64 } from "@exodus/bytes/base64.js";
import {
  createFolderTileAtom,
  folderIconRequest,
  folderProjects,
  folderTileSource,
} from "@t3tools/client-runtime/fork-folder-tile";
import {
  enlargeTilePixels,
  faviconTile,
  TILE_PIXEL_ART_MAX,
  tileArtPixels,
  type TilePixels,
} from "@t3tools/client-runtime/fork-tile-art";
import type { HomeProjectScope } from "@t3tools/client-runtime/state/home-project-scopes";
import * as Atom from "effect/reactivity/Atom";
import { convertIndexedToRgb, decode, encode, hasPngSignature } from "fast-png";

import { assetEnvironment } from "../src/state/assets";
import { environmentSession } from "../src/state/session";
import { environmentThreadShells } from "../src/state/threads";
import { no3ySprintTileFileAtom } from "./no3ySprintTileFile";

/** The longest side favicons are read and kept at. The Mac reads them at 256, which takes the
    phone's JavaScript four times as long; under 128 the white or original guess starts to differ. */
const TILE_IMAGE_SIZE = 128;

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
async function readableFavicon(url: string): Promise<string> {
  const png = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const [depth, colorType] = [png[24], png[25]];
  if (!hasPngSignature(png) || colorType !== 3 || depth === 8) return url;
  const image = decode(png);
  const { width, height } = image;
  const data = convertIndexedToRgb(image);
  const channels = data.length / (width * height);
  return `data:image/png;base64,${toBase64(encode({ width, height, data, channels, depth: 8 }))}`;
}

/** The favicon's pixels, whatever its format: iOS decodes it and hands it back as a PNG. */
async function readFavicon(url: string): Promise<{ pixels: TilePixels }> {
  const [{ Image }, { ImageManipulator, SaveFormat }, { File }] = await Promise.all([
    import("expo-image"),
    import("expo-image-manipulator"),
    import("expo-file-system"),
  ]);
  const loaded = await Image.loadAsync(
    { uri: await readableFavicon(url) },
    { maxWidth: TILE_IMAGE_SIZE, maxHeight: TILE_IMAGE_SIZE },
  );
  const context = ImageManipulator.manipulate(loaded);
  try {
    const longest = Math.max(loaded.width, loaded.height);
    // An SVG is never this small: iOS enlarges one to the size asked for, whatever its own is.
    const pixelArt = longest <= TILE_PIXEL_ART_MAX;
    // Pixel art is redrawn at its own size: untouched, it can save as the palette PNG it came from.
    const size = pixelArt ? longest : TILE_IMAGE_SIZE;
    context.resize(loaded.width === longest ? { width: size } : { height: size });
    const rendered = await context.renderAsync();
    try {
      const saved = await rendered.saveAsync({ format: SaveFormat.PNG, base64: true });
      new File(saved.uri).delete();
      const pixels = pngPixels(fromBase64(saved.base64!));
      return { pixels: pixelArt ? enlargeTilePixels(pixels, TILE_IMAGE_SIZE) : pixels };
    } finally {
      rendered.release();
    }
  } finally {
    context.release();
    loaded.release();
  }
}

const phoneTiles: Parameters<typeof faviconTile>[0] = {
  read: readFavicon,
  encode: (art, { pixels }) => {
    const image = tileArtPixels(art, pixels);
    return image === null
      ? null
      : `data:image/png;base64,${toBase64(encode({ ...image, channels: 4, depth: 8 }))}`;
  },
};

/** Looks up a folder's projects, once for every header. */
const folderProjectsAtom = Atom.make((get) =>
  folderProjects(get(environmentThreadShells.threadShellsAtom)),
);

const tileAtom = createFolderTileAtom({
  connectionAtom: environmentSession.preparedConnectionValueAtom,
  iconAssetAtom: (folder) => assetEnvironment.createUrl(folderIconRequest(folder)),
  tileFileAtom: no3ySprintTileFileAtom,
  makeTile: (projectId, url, markKind) => faviconTile(phoneTiles, projectId, url, markKind),
});

/** Changes only with the drawn tile, so a thread's update does not redraw every folder's header. */
export const no3yFolderTileAtom = Atom.family((folder: HomeProjectScope) =>
  Atom.make((get) =>
    get(
      tileAtom(
        folderTileSource(
          folder.title,
          folder.representative,
          get(folderProjectsAtom)(folder.projects),
        ),
      ),
    ),
  ).pipe(Atom.withLabel("no3y-folder-tile")),
);
