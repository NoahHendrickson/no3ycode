import { WORKSPACE_IMAGE_PREVIEW_EXTENSIONS } from "./mediaPreview.ts";

export const PROJECT_FAVICON_FALLBACK_MARKER = "project-favicon-missing";

export const PROJECT_FAVICON_EXTENSIONS = [...WORKSPACE_IMAGE_PREVIEW_EXTENSIONS, ".icns"] as const;

export function isProjectFaviconPath(path: string): boolean {
  const literalPath = path.toLowerCase();
  return PROJECT_FAVICON_EXTENSIONS.some((extension) => literalPath.endsWith(extension));
}

export function getProjectFaviconResourceKey(
  environmentId: string,
  workspaceRoot: string,
  faviconPath?: string | null,
) {
  return JSON.stringify([environmentId, workspaceRoot, faviconPath || null]);
}

// Lists read this for every row, and parsing with URL (a JS polyfill on Hermes) is slow and walks
// a whole inline data: favicon; the last path segment is all either caller needs.
function lastPathSegment(url: string): string {
  const end = url.search(/[?#]/);
  const path = end === -1 ? url : url.slice(0, end);
  return path.slice(path.lastIndexOf("/") + 1);
}

export function getProjectFaviconCacheKey(
  environmentId: string,
  workspaceRoot: string,
  url: string,
) {
  return JSON.stringify([environmentId, workspaceRoot, lastPathSegment(url)]);
}

/* fork:begin fork-sprint-tiles — see .fork/customizations.yaml#fork-sprint-tiles */
/** The favicon's revision: the content-hashed file name its asset URL ends in. */
export function projectFaviconRevision(url: string): string {
  try {
    const pathname = new URL(url, "https://t3.invalid").pathname;
    return pathname.slice(pathname.lastIndexOf("/") + 1);
  } catch {
    return url;
  }
}
/* fork:end fork-sprint-tiles */

export function isProjectFaviconFallbackUrl(url: string | null | undefined): boolean {
  if (!url || url.startsWith("data:")) return false;
  return lastPathSegment(url) === PROJECT_FAVICON_FALLBACK_MARKER;
}
