/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/** Where a folder's icon comes from — see `.fork/customizations.yaml#fork-folder-icons`. */
import { useAtomValue } from "@effect/atom-react";
import { projectFaviconResource } from "@t3tools/client-runtime/state/assets";
import type { AssetCreateUrlResult } from "@t3tools/contracts";
import {
  isProjectFaviconFallbackUrl,
  projectFaviconRevision,
} from "@t3tools/shared/projectFavicon";
import { AsyncResult, Atom } from "effect/reactivity";

import { hasDefaultProjectIcon } from "~/components/settings/ProjectSettingsPanel.logic";
import { Badge } from "~/components/ui/badge";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { assetEnvironment } from "~/state/assets";

const NOT_ASKED = Atom.make(AsyncResult.initial<AssetCreateUrlResult, never>(false)).pipe(
  Atom.withLabel("folder-icon:not-asked"),
);

export function hasCustomFolderIcon(folder: SidebarProjectSnapshot): boolean {
  return folder.memberProjects.some((member) => !hasDefaultProjectIcon(member));
}

/** The icon file the server resolved, "" when the folder has none, null while that is unknown. It
    is the query ProjectFavicon draws from, so it costs no request of its own. */
function useServedIconFile(folder: SidebarProjectSnapshot, ask: boolean): string | null {
  const result = useAtomValue(
    ask && folder.projectIcon == null
      ? assetEnvironment.createUrl({
          environmentId: folder.environmentId,
          input: { resource: projectFaviconResource(folder.workspaceRoot, folder.faviconPath) },
        })
      : NOT_ASKED,
  );
  const url = AsyncResult.getOrElse(result, () => null)?.relativeUrl;
  if (url === undefined) return null;
  if (isProjectFaviconFallbackUrl(url)) return "";
  // `v<hash>-<file name>`, URL-encoded.
  return decodeURIComponent(projectFaviconRevision(url)).replace(/^v[0-9a-f]+-/, "");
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
  const missing = served !== null && served !== path.slice(path.search(/[^\\/]*$/));
  return missing ? `File not found: ${path}` : path;
}

export function CustomIconBadge(props: { readonly custom: boolean }) {
  return (
    <Badge variant={props.custom ? "info" : "secondary"}>
      {props.custom ? "Custom" : "Automatic"}
    </Badge>
  );
}
