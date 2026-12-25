/** The tile heading each folder's group, live — see
    `.fork/customizations.yaml#fork-sidebar-profiles`. */
import { createFolderTileAtom } from "@t3tools/client-runtime/fork-folder-tile";

import { environmentSession } from "~/state/session";

import { folderIconAssetAtom } from "../folderIcons/folderIconAsset";
import { sprintTileFileAtom } from "../sprints/sprintTileFile";
import { repositoryTile } from "../sprints/sprintTileMaker";

export const folderTileAtom = createFolderTileAtom({
  connectionAtom: environmentSession.preparedConnectionValueAtom,
  iconAssetAtom: folderIconAssetAtom,
  tileFileAtom: sprintTileFileAtom,
  makeTile: repositoryTile,
});
