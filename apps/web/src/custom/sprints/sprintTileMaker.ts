/**
 * Making a sprint's tile from its folders' favicons and keeping it current — see
 * `.fork/customizations.yaml#fork-sprint-tiles`. The tile is made at creation, and again when a
 * client sees it missing, from an older generator, or made from a favicon that has since changed.
 */
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { projectFaviconResource, resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import {
  decodeSprintTile,
  SPRINT_TILE_FILE,
  SPRINT_TILE_VERSION,
  type SprintTile,
  sprintMonogramTile,
  sprintOtherProjectIds,
  sprintTileColor,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { type EnvironmentId, ProjectId } from "@t3tools/contracts";
import { isProjectFaviconFallbackUrl } from "@t3tools/shared/projectFavicon";
import type { AtomRegistry } from "effect/reactivity";

import { readProject } from "~/state/entities";
import { assetEnvironment } from "~/state/assets";
import { readPreparedConnection } from "~/state/session";

import { type HostFolder, quietFolderFiles } from "../hostFolderFiles";
import { maskBounds, readTileArt } from "./sprintTileArt";
import { SPRINT_PROJECTS_FILE } from "./sprintSeedFiles";

/** The pixel size favicons are read at, and the longest side of the image a tile stores. */
const READ_SIZE = 256;
const STORED_SIZE = 96;
/** At or under this size a favicon is pixel art: it scales without smoothing. */
const PIXEL_ART_MAX = 48;

interface FaviconSource {
  readonly projectId: string;
  readonly revision: string;
  readonly url: string;
}

/** The project's favicon URL and revision, or null when it has none. An icon the owner picked in
    project settings (lucide, emoji, monogram) is not artwork, so it counts as none. */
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
  if (result._tag !== "Success") return null;
  const { relativeUrl } = result.value;
  if (isProjectFaviconFallbackUrl(relativeUrl)) return null;
  const connection = readPreparedConnection(project.environmentId);
  const url = connection === null ? null : resolveAssetUrl(connection.httpBaseUrl, relativeUrl);
  if (url === null) return null;
  // The file name carries the favicon's content hash (AssetAccess), so it names this version.
  const revision = new URL(relativeUrl, "https://t3.invalid").pathname.split("/").at(-1) ?? "";
  return { projectId: project.id, revision, url };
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
  const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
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
  const scale = STORED_SIZE / Math.max(image.naturalWidth, image.naturalHeight);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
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

/** The tile for a favicon, or null when it shows nothing usable. */
async function tileFromFavicon(source: FaviconSource): Promise<SprintTile | null> {
  const image = await loadImage(source.url);
  const smooth = Math.max(image.naturalWidth, image.naturalHeight) > PIXEL_ART_MAX;
  const { context } = fitted(image, READ_SIZE, smooth);
  const art = readTileArt(context.getImageData(0, 0, READ_SIZE, READ_SIZE));
  const sourceField = { source: { projectId: source.projectId, revision: source.revision } };
  if (art.kind === "empty") return null;
  if (art.kind === "art") {
    return {
      version: SPRINT_TILE_VERSION,
      kind: "art",
      color: sprintTileColor(art.base),
      image: artPng(image, smooth, art.ownTile),
      ...sourceField,
    };
  }
  const glyph = glyphPng(art.mask, smooth);
  return glyph === null
    ? null
    : {
        version: SPRINT_TILE_VERSION,
        kind: "glyph",
        color: sprintTileColor(art.base),
        image: glyph,
        ...sourceField,
      };
}

/** The sprint's folders, base first, as projects this client knows. */
function sprintProjects(
  environmentId: EnvironmentId,
  baseProjectId: string,
  otherProjectIds: ReadonlyArray<string>,
): EnvironmentProject[] {
  return [baseProjectId, ...otherProjectIds].flatMap((id) => {
    const project = readProject({ environmentId, projectId: ProjectId.make(id) });
    return project === null ? [] : [project];
  });
}

export interface SprintTileTarget {
  readonly folder: HostFolder;
  readonly name: string;
  readonly baseProjectId: string;
}

/** Makes the tile and writes it; falls back to the monogram when no favicon gives one. */
async function writeTile(
  registry: AtomRegistry.AtomRegistry,
  target: SprintTileTarget,
  source: FaviconSource | null,
): Promise<void> {
  const tile =
    (source === null ? null : await tileFromFavicon(source).catch(() => null)) ??
    sprintMonogramTile(target.name);
  const files = quietFolderFiles(registry, target.folder);
  await files.write(SPRINT_TILE_FILE, JSON.stringify(tile));
  // Reading it refreshes the query every drawn tile watches.
  await files.read(SPRINT_TILE_FILE);
}

const checked = new Set<string>();
const tileKey = (folder: HostFolder) => `${folder.environmentId}\n${folder.cwd}`;

/** A new sprint's tile, from the folders picked for it. Its drawn tiles skip their own check. */
export async function makeSprintTile(
  registry: AtomRegistry.AtomRegistry,
  target: SprintTileTarget,
  projects: ReadonlyArray<EnvironmentProject>,
): Promise<void> {
  checked.add(tileKey(target.folder));
  await writeTile(registry, target, await firstFaviconSource(registry, projects)).catch(() => {});
}

/** Once a session per sprint: makes the tile again when it is missing, from an older generator,
    or no longer from the favicon its folders would give now. Failures stay quiet; the sprint
    shows its live monogram meanwhile. */
export async function keepSprintTile(
  registry: AtomRegistry.AtomRegistry,
  target: SprintTileTarget,
): Promise<void> {
  const key = tileKey(target.folder);
  if (checked.has(key)) return;
  checked.add(key);
  try {
    const files = quietFolderFiles(registry, target.folder);
    const stored = decodeSprintTile(await files.read(SPRINT_TILE_FILE));
    const others = sprintOtherProjectIds(await files.read(SPRINT_PROJECTS_FILE));
    const projects = sprintProjects(target.folder.environmentId, target.baseProjectId, others);
    const source = await firstFaviconSource(registry, projects);
    const current =
      stored !== null &&
      (source === null
        ? stored.source === undefined
        : stored.source?.projectId === source.projectId &&
          stored.source.revision === source.revision);
    if (!current) await writeTile(registry, target, source);
  } catch {
    checked.delete(key);
  }
}
