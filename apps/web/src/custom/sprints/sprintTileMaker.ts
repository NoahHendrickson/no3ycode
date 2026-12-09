/**
 * Making a sprint's tile from its folders' favicons and keeping it current — see
 * `.fork/customizations.yaml#fork-sprint-tiles`. The tile is made when the sprint is created, and
 * again from the sidebar's once-a-session sprint refresh when it is missing, from an older
 * generator, or made from a favicon that has since changed.
 */
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { projectFaviconResource, resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import {
  decodeSprintTile,
  SPRINT_TILE_FILE,
  SPRINT_TILE_VERSION,
  type SprintFaviconTileKind,
  type SprintTile,
  type SprintTileChoices,
  sprintTileColor,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { type EnvironmentId, ProjectId } from "@t3tools/contracts";
import {
  isProjectFaviconFallbackUrl,
  projectFaviconRevision,
} from "@t3tools/shared/projectFavicon";
import type { AtomRegistry } from "effect/reactivity";

import { readProject } from "~/state/entities";
import { assetEnvironment } from "~/state/assets";
import { readPreparedConnection } from "~/state/session";

import type { HostFolder } from "@t3tools/client-runtime/fork-host-folder-files";
import { quietFolderFiles } from "../hostFolderFiles";
import { maskBounds, readTileArt } from "./sprintTileArt";
import { listedSprintProjects, SPRINT_PROJECTS_FILE } from "./sprintProjectsFile";

/** The pixel size favicons are read at, and the longest side of the image a tile stores. */
const READ_SIZE = 256;
const STORED_SIZE = 96;
/** At or under this size a favicon is pixel art: it scales without smoothing. */
const PIXEL_ART_MAX = 48;

const MONOGRAM: SprintTile = { version: SPRINT_TILE_VERSION, kind: "monogram" };

interface FaviconSource {
  readonly projectId: string;
  readonly revision: string;
  readonly url: string;
}

/** The project's favicon URL and revision, or null when it has none. An icon the owner picked in
    project settings (lucide, emoji, monogram) is not artwork, so it counts as none. Throws when it
    cannot tell, so a stored tile is never replaced on a failed lookup. */
async function faviconSource(
  registry: AtomRegistry.AtomRegistry,
  project: EnvironmentProject,
): Promise<FaviconSource | null> {
  if (project.projectIcon != null) return null;
  const result = await executeAtomQuery(
    registry,
    assetEnvironment.createUrl({
      environmentId: project.environmentId,
      input: { resource: projectFaviconResource(project.workspaceRoot, project.faviconPath) },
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

/** The first of these projects with a favicon. */
async function firstFaviconSource(
  registry: AtomRegistry.AtomRegistry,
  projects: ReadonlyArray<EnvironmentProject>,
): Promise<FaviconSource | null> {
  for (const project of projects) {
    const source = await faviconSource(registry, project);
    if (source !== null) return source;
  }
  return null;
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const response = await fetch(url);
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

/** The sprint's folders, base first. The base project must have loaded; another one this client
    does not know was removed (an environment's projects load together), so it is skipped. */
function sprintProjects(
  environmentId: EnvironmentId,
  baseProjectId: string,
  otherProjectIds: ReadonlyArray<string>,
): EnvironmentProject[] {
  const base = readProject({ environmentId, projectId: ProjectId.make(baseProjectId) });
  if (base === null) throw new Error("The sprint's project has not loaded.");
  return [
    base,
    ...otherProjectIds.flatMap((id) => {
      const project = readProject({ environmentId, projectId: ProjectId.make(id) });
      return project === null || project.id === base.id ? [] : [project];
    }),
  ];
}

export interface SprintTileTarget {
  readonly folder: HostFolder;
  readonly baseProjectId: string;
}

type TileFiles = ReturnType<typeof quietFolderFiles>;

/** The favicon the sprint's tile is made from (null when its folders have none), or undefined
    while the sprint is still being seeded (no PROJECTS.md yet). */
async function tileSource(
  registry: AtomRegistry.AtomRegistry,
  files: TileFiles,
  target: SprintTileTarget,
): Promise<FaviconSource | null | undefined> {
  const projectsFile = await files.read(SPRINT_PROJECTS_FILE);
  if (projectsFile === null) return undefined;
  const projects = sprintProjects(
    target.folder.environmentId,
    target.baseProjectId,
    listedSprintProjects(projectsFile).map((project) => project.id),
  );
  return firstFaviconSource(registry, projects);
}

/** Makes the tile from the favicon as `markKind` (the guess when undefined) and writes it in one go
    with that pick and the owner's other picks. */
async function makeSprintTile(
  files: TileFiles,
  source: FaviconSource | null,
  markKind: SprintFaviconTileKind | undefined,
): Promise<void> {
  const tile = (source === null ? null : await tileFromFavicon(source, markKind)) ?? MONOGRAM;
  // Read again after the slow favicon work, so a fill or size picked meanwhile is not written over.
  const picks = decodeSprintTile(await files.read(SPRINT_TILE_FILE));
  await files.write(
    SPRINT_TILE_FILE,
    JSON.stringify({ ...tile, fill: picks?.fill, markScale: picks?.markScale, markKind }),
  );
  // Reading it refreshes the query every drawn tile watches.
  await files.read(SPRINT_TILE_FILE);
}

/** Makes the sprint's tile again when it is missing, from an older generator, or no longer from
    the favicon its folders give now. A sprint still being seeded is left alone; its creation makes
    the tile once seeding is done. Throws when it cannot tell, leaving the stored tile as it is. */
export async function keepSprintTile(
  registry: AtomRegistry.AtomRegistry,
  target: SprintTileTarget,
): Promise<void> {
  const files = quietFolderFiles(registry, target.folder);
  const source = await tileSource(registry, files, target);
  if (source === undefined) return;
  const stored = decodeSprintTile(await files.read(SPRINT_TILE_FILE));
  const current =
    stored !== null &&
    (source === null
      ? stored.kind === "monogram"
      : stored.kind !== "monogram" &&
        stored.source.projectId === source.projectId &&
        stored.source.revision === source.revision);
  if (!current) await makeSprintTile(files, source, stored?.markKind);
}

/** Sets the owner's picks on the sprint's tile; a pick set to undefined goes back to the made one
    (JSON drops it). A sprint with no readable tile yet gets a monogram, which is what it draws
    already; the next refresh swaps in its favicon's art and keeps the picks. */
export async function setSprintTileChoice(
  registry: AtomRegistry.AtomRegistry,
  folder: HostFolder,
  patch: SprintTileChoices,
): Promise<void> {
  const files = quietFolderFiles(registry, folder);
  const stored = decodeSprintTile(await files.read(SPRINT_TILE_FILE)) ?? MONOGRAM;
  await files.write(SPRINT_TILE_FILE, JSON.stringify({ ...stored, ...patch }));
  await files.read(SPRINT_TILE_FILE);
}

/** Makes the sprint's tile again from its favicon as `markKind` (undefined goes back to the guess),
    and stores the pick with it. */
export async function setSprintTileMarkKind(
  registry: AtomRegistry.AtomRegistry,
  target: SprintTileTarget,
  markKind: SprintFaviconTileKind | undefined,
): Promise<void> {
  const files = quietFolderFiles(registry, target.folder);
  const source = await tileSource(registry, files, target);
  if (source !== undefined) await makeSprintTile(files, source, markKind);
}
