/** The icon file a folder's host serves — see `.fork/customizations.yaml#fork-folder-icons`. */
import { folderIconRequest } from "@t3tools/client-runtime/fork-folder-tile";
import type { ProjectFaviconTarget } from "@t3tools/client-runtime/project-favicon-cache";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { assetEnvironment } from "~/state/assets";

/** The answer behind the icon, which ProjectFavicon's URL leaves out: the file's path and revision,
    and whether the lookup failed. */
export function folderIconAssetAtom(target: ProjectFaviconTarget) {
  return assetEnvironment.createUrl(folderIconRequest(target));
}

/** `refreshProjectFaviconUrl` renews only ProjectFavicon's own URL, so this query needs its own. */
export function refreshFolderIconAsset(target: ProjectFaviconTarget) {
  appAtomRegistry.refresh(folderIconAssetAtom(target));
}
