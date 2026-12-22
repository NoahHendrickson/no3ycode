/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/** Where a folder's icon comes from — see `.fork/customizations.yaml#fork-folder-icons`. */
import { useAtomValue } from "@effect/atom-react";
import { projectFaviconResource } from "@t3tools/client-runtime/state/assets";
import type { AssetCreateUrlResult } from "@t3tools/contracts";
import { isProjectFaviconFallbackUrl } from "@t3tools/shared/projectFavicon";
import { AsyncResult, Atom } from "effect/reactivity";
import { useEffect } from "react";

import { hasDefaultProjectIcon } from "~/components/settings/ProjectSettingsPanel.logic";
import { Badge } from "~/components/ui/badge";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { assetEnvironment, refreshProjectFaviconUrl } from "~/state/assets";

const NOT_ASKED = Atom.make(AsyncResult.initial<AssetCreateUrlResult, never>(false)).pipe(
  Atom.withLabel("folder-icon:not-asked"),
);

export function hasCustomFolderIcon(folder: SidebarProjectSnapshot): boolean {
  return folder.memberProjects.some((member) => !hasDefaultProjectIcon(member));
}

/** The icon file the server resolved, "" when the folder has none, null while that is unknown. It
    is the query ProjectFavicon draws from, so only a chosen file costs a request of its own. */
function useServedIconFile(folder: SidebarProjectSnapshot, ask: boolean): string | null {
  const { environmentId, workspaceRoot: cwd } = folder;
  const chosen = folder.projectIcon == null ? (folder.faviconPath ?? null) : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the answer is kept for half an hour, and the file may have been deleted on its host since
  useEffect(() => {
    if (ask && chosen !== null)
      refreshProjectFaviconUrl({ environmentId, cwd, faviconPath: chosen });
  }, [ask, chosen, cwd, environmentId]);
  const result = useAtomValue(
    ask && folder.projectIcon == null
      ? assetEnvironment.createUrl({
          environmentId: folder.environmentId,
          input: { resource: projectFaviconResource(folder.workspaceRoot, folder.faviconPath) },
        })
      : NOT_ASKED,
  );
  const asset = AsyncResult.getOrElse(result, () => null);
  if (asset === null) return null;
  return isProjectFaviconFallbackUrl(asset.relativeUrl) ? "" : (asset.sourcePath ?? null);
}

/** A path as the host would report it. The host does not say which file it fell back to, so a chosen
    file counts as gone when this spelling differs from the served one. */
function hostSpelling(path: string): string {
  const parts: string[] = [];
  for (const part of path.split(/[\\/]+/)) {
    if (part === "..") parts.pop();
    else if (part !== ".") parts.push(part);
  }
  return parts.join("/");
}

/** One line on where the icon comes from. `ask` false holds the request until the row is seen. */
export function useFolderIconSource(folder: SidebarProjectSnapshot, ask = true): string {
  return folderIconSource(folder, useServedIconFile(folder, ask));
}

export function folderIconSource(folder: SidebarProjectSnapshot, served: string | null): string {
  const icon = folder.projectIcon ?? null;
  const path = folder.faviconPath ?? null;
  if (hasDefaultProjectIcon(folder)) {
    if (hasCustomFolderIcon(folder)) return "Custom on another checkout";
    if (icon !== null || served === null) return "Automatic";
    return served === ""
      ? "Initials, no icon found in the folder"
      : `${served}, found in the folder`;
  }
  if (icon?.kind === "lucide") return `${icon.name} · ${icon.color}`;
  if (icon?.kind === "monogram") return `${icon.text} · ${icon.color}`;
  if (icon?.kind === "emoji") return "Emoji";
  if (path === null) return "Automatic";
  // The server falls back to the automatic icon without a word when the chosen file is gone.
  const missing = served !== null && hostSpelling(served) !== hostSpelling(path);
  return missing ? `File not found: ${path}` : path;
}

export function CustomIconBadge(props: { readonly custom: boolean }) {
  return (
    <Badge variant={props.custom ? "info" : "secondary"}>
      {props.custom ? "Custom" : "Automatic"}
    </Badge>
  );
}
