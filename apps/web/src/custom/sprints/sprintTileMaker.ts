/**
 * Making a sprint's tile from its base folder's favicon and keeping it current — see
 * `.fork/customizations.yaml#fork-sprint-tiles`. The tile is made when the sprint is created, and
 * again from the sidebar's once-a-session sprint refresh when it is missing, from an older
 * generator, or made from a favicon that has since changed.
 */
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import {
  coordinatorTilePath,
  decodeSprintTile,
  decodeSprintTileChoices,
  SPRINT_TILE_FILE,
  SPRINT_TILE_VERSION,
  type SprintFaviconTileKind,
  type SprintTile,
  type SprintTileChoices,
  sprintTileColor,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  isProjectFaviconFallbackUrl,
  projectFaviconRevision,
} from "@t3tools/shared/projectFavicon";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { readProject } from "~/state/entities";
import { readPreparedConnection } from "~/state/session";

import type { HostFolder } from "@t3tools/client-runtime/fork-host-folder-files";
import { folderIconAssetAtom } from "../folderIcons/folderIconAsset";
import { quietFolderFiles } from "../hostFolderFiles";
import { maskBounds, readTileArt } from "./sprintTileArt";

/** The pixel size favicons are read at, and the longest side of the image a tile stores. */
const READ_SIZE = 256;
const STORED_SIZE = 96;
/** At or under this size a favicon is pixel art: it scales without smoothing. */
const PIXEL_ART_MAX = 48;
/** A favicon that never arrives must not hold up the folder's later tile changes. */
const FAVICON_TIMEOUT_MS = 15_000;

const MONOGRAM: SprintTile = { version: SPRINT_TILE_VERSION, kind: "monogram" };

interface FaviconSource {
  readonly projectId: string;
  readonly revision: string;
  readonly url: string;
}

type TileProject = Pick<
  EnvironmentProject,
  "environmentId" | "id" | "workspaceRoot" | "faviconPath" | "projectIcon"
>;

/** The project's favicon URL and revision, or null when it has none. An icon the owner picked in
    project settings (lucide, emoji, monogram) is not artwork, so it counts as none. Throws when it
    cannot tell, so a stored tile is never replaced on a failed lookup. */
async function faviconSource(
  registry: AtomRegistry.AtomRegistry,
  project: TileProject,
): Promise<FaviconSource | null> {
  if (project.projectIcon != null) return null;
  const result = await executeAtomQuery(
    registry,
    folderIconAssetAtom({
      environmentId: project.environmentId,
      cwd: project.workspaceRoot,
      faviconPath: project.faviconPath ?? null,
    }),
    { reportFailure: false, reportDefect: false },
  );
  if (result._tag !== "Success") throw new Error("The project's favicon could not be looked up.");
  const { relativeUrl } = result.value;
  if (isProjectFaviconFallbackUrl(relativeUrl)) return null;
  const connection = readPreparedConnection(project.environmentId);
  const url = connection === null ? null : resolveAssetUrl(connection.httpBaseUrl, relativeUrl);
  if (url === null) throw new Error("The project's machine is not connected.");
  return { projectId: project.id, revision: projectFaviconRevision(relativeUrl), url };
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const response = await fetch(url, { signal: AbortSignal.timeout(FAVICON_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Favicon request failed with ${response.status}.`);
  const objectUrl = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** An SVG with only a viewBox can report no natural size; it is drawn at the read size. */
function naturalSize(image: HTMLImageElement) {
  return { width: image.naturalWidth || READ_SIZE, height: image.naturalHeight || READ_SIZE };
}

function canvas2d(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (context === null) throw new Error("Canvas is unavailable.");
  return { canvas, context };
}

/** The image scaled to fit `size`, centred, with `smooth` scaling. */
function fitted(image: HTMLImageElement, size: number, smooth: boolean) {
  const { canvas, context } = canvas2d(size, size);
  context.imageSmoothingEnabled = smooth;
  const natural = naturalSize(image);
  const scale = Math.min(size / natural.width, size / natural.height);
  const width = natural.width * scale;
  const height = natural.height * scale;
  context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  return { canvas, context };
}

/** A white mark from the mask, cropped to what it covers, its longest side STORED_SIZE. */
function glyphPng(mask: Float32Array, smooth: boolean): string | null {
  const bounds = maskBounds(mask, READ_SIZE);
  if (bounds === null) return null;
  const crop = canvas2d(bounds.width, bounds.height);
  const pixels = crop.context.createImageData(bounds.width, bounds.height);
  for (let y = 0; y < bounds.height; y++) {
    for (let x = 0; x < bounds.width; x++) {
      const out = (y * bounds.width + x) * 4;
      pixels.data[out] = pixels.data[out + 1] = pixels.data[out + 2] = 255;
      pixels.data[out + 3] = Math.round(255 * mask[(y + bounds.y) * READ_SIZE + x + bounds.x]!);
    }
  }
  crop.context.putImageData(pixels, 0, 0);
  const scale = STORED_SIZE / Math.max(bounds.width, bounds.height);
  const out = canvas2d(
    Math.max(1, Math.round(bounds.width * scale)),
    Math.max(1, Math.round(bounds.height * scale)),
  );
  out.context.imageSmoothingEnabled = smooth;
  out.context.drawImage(crop.canvas, 0, 0, out.canvas.width, out.canvas.height);
  return out.canvas.toDataURL("image/png");
}

/** The favicon as it is, its longest side STORED_SIZE; a full square gets rounded corners. */
function artPng(image: HTMLImageElement, smooth: boolean, ownTile: boolean): string {
  const natural = naturalSize(image);
  const scale = STORED_SIZE / Math.max(natural.width, natural.height);
  const width = Math.max(1, Math.round(natural.width * scale));
  const height = Math.max(1, Math.round(natural.height * scale));
  const { canvas, context } = canvas2d(width, height);
  context.imageSmoothingEnabled = smooth;
  if (ownTile) {
    context.beginPath();
    context.roundRect(0, 0, width, height, Math.min(width, height) * 0.2);
    context.clip();
  }
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/png");
}

/** The tile for a favicon, made as `markKind` when the owner picked one, or null when it shows
    nothing usable. Throws when it cannot be read. */
async function tileFromFavicon(
  source: FaviconSource,
  markKind: SprintFaviconTileKind | undefined,
): Promise<SprintTile | null> {
  const image = await loadImage(source.url);
  const natural = naturalSize(image);
  const smooth = Math.max(natural.width, natural.height) > PIXEL_ART_MAX;
  const { context } = fitted(image, READ_SIZE, smooth);
  const art = readTileArt(context.getImageData(0, 0, READ_SIZE, READ_SIZE), markKind);
  if (art.kind === "empty") return null;
  const image64 =
    art.kind === "art" ? artPng(image, smooth, art.ownTile) : glyphPng(art.mask, smooth);
  if (image64 === null) return null;
  return {
    version: SPRINT_TILE_VERSION,
    kind: art.kind,
    color: sprintTileColor(art.base),
    image: image64,
    source: { projectId: source.projectId, revision: source.revision },
  };
}

/** Coordinators use the current folder artwork with their own art choice. */
export async function repositoryTile(
  projectId: string,
  url: string,
  markKind: SprintFaviconTileKind | undefined,
) {
  if (isProjectFaviconFallbackUrl(url)) return null;
  const tile = await tileFromFavicon(
    { projectId, revision: projectFaviconRevision(url), url },
    markKind,
  );
  return tile?.kind === "monogram" ? null : tile;
}

export interface SprintTileTarget {
  readonly folder: HostFolder;
  readonly baseProjectId: string;
}

type TileFiles = ReturnType<typeof quietFolderFiles>;

/** The favicon the sprint's tile is made from, or null when its base folder has none. Only the
    base folder counts: the other folders are repos the sprint works in, and borrowing one's
    favicon gives the sprint that app's logo. */
async function tileSource(
  registry: AtomRegistry.AtomRegistry,
  target: SprintTileTarget,
  base: TileProject | null = readProject({
    environmentId: target.folder.environmentId,
    projectId: ProjectId.make(target.baseProjectId),
  }),
): Promise<FaviconSource | null> {
  if (base === null) throw new Error("The sprint's project has not loaded.");
  return faviconSource(registry, base);
}

/** The last change to each folder's tile. Every change reads the stored tile and writes it back, so
    they take turns: a remake never undoes a pick made while it loaded the favicon. */
const tileChanges = new Map<string, Promise<void>>();

function inTurn(folder: HostFolder, change: () => Promise<void>): Promise<void> {
  const key = `${folder.environmentId}:${folder.cwd}`;
  const run = (tileChanges.get(key) ?? Promise.resolve()).then(change, change);
  tileChanges.set(key, run);
  const settled = () => {
    if (tileChanges.get(key) === run) tileChanges.delete(key);
  };
  void run.then(settled, settled);
  return run;
}

/** Makes the tile from the favicon as `markKind` (the guess when undefined) and writes it in one go
    with that pick and the owner's other picks. */
async function makeSprintTile(
  files: TileFiles,
  source: FaviconSource | null,
  patch: SprintTileChoices,
): Promise<void> {
  const { markKind } = patch;
  const tile = (source === null ? null : await tileFromFavicon(source, markKind)) ?? MONOGRAM;
  // Read again after the slow favicon work, so a fill or size picked meanwhile is not written over.
  const picks = decodeSprintTile(await files.read(SPRINT_TILE_FILE));
  await files.write(
    SPRINT_TILE_FILE,
    JSON.stringify({ ...tile, fill: picks?.fill, markScale: picks?.markScale, ...patch }),
  );
  // Reading it refreshes the query every drawn tile watches.
  await files.read(SPRINT_TILE_FILE);
}

/** Makes the sprint's tile again when it is missing, from an older generator, or no longer from
    the favicon its base folder gives now. Throws when it cannot tell, leaving the stored tile as it
    is. A caller that just changed the folder's icon passes the folder as `base`. */
export function keepSprintTile(
  registry: AtomRegistry.AtomRegistry,
  target: SprintTileTarget,
  base?: TileProject,
): Promise<void> {
  return inTurn(target.folder, async () => {
    const files = quietFolderFiles(registry, target.folder);
    const source = await tileSource(registry, target, base);
    const stored = decodeSprintTile(await files.read(SPRINT_TILE_FILE));
    const current =
      stored !== null &&
      (source === null
        ? stored.kind === "monogram"
        : stored.kind !== "monogram" &&
          stored.source.projectId === source.projectId &&
          stored.source.revision === source.revision);
    if (!current) await makeSprintTile(files, source, { markKind: stored?.markKind });
  });
}

async function updateTileChoices(
  files: TileFiles,
  path: string,
  decode: (text: string | null) => SprintTileChoices,
  patch: SprintTileChoices,
) {
  const stored = decode(await files.read(path));
  await files.write(path, JSON.stringify({ ...stored, ...patch }));
  await files.read(path);
}

export function setCoordinatorTileChoices(
  registry: AtomRegistry.AtomRegistry,
  folder: HostFolder,
  threadId: string,
  patch: SprintTileChoices,
) {
  return updateTileChoices(
    quietFolderFiles(registry, folder),
    coordinatorTilePath(threadId),
    decodeSprintTileChoices,
    patch,
  );
}

export function setSprintTileChoices(
  registry: AtomRegistry.AtomRegistry,
  target: SprintTileTarget,
  patch: SprintTileChoices,
): Promise<void> {
  return inTurn(target.folder, async () => {
    const files = quietFolderFiles(registry, target.folder);
    // Clearing the art mode also rebuilds the stored image, this time with the automatic choice.
    if ("markKind" in patch) {
      return makeSprintTile(files, await tileSource(registry, target), patch);
    }
    return updateTileChoices(
      files,
      SPRINT_TILE_FILE,
      (text) => decodeSprintTile(text) ?? MONOGRAM,
      patch,
    );
  });
}
