/** The tile heading a folder's group — see `.fork/customizations.yaml#fork-sidebar-profiles`. */
import { useAtomValue } from "@effect/atom-react";
import { type folderProjects, folderTileSource } from "@t3tools/client-runtime/fork-folder-tile";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ReactNode } from "react";

import { ProjectFavicon } from "~/components/ProjectFavicon";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

import { FolderIcon } from "../icons/lucide-hugeicons";
import { SIDEBAR_V2_CARD_ALIGNMENT_PX } from "../sidebarV2CardAlignment";
import { SprintTileMark } from "../sprints/SprintTile";
import { folderTileAtom } from "./folderTileDrawn";

const MARK_SIZE = SIDEBAR_V2_CARD_ALIGNMENT_PX.headerMarkBox;

/** The folder's icon as Settings draws it, in no tile of its own. */
function BareFolderIcon(props: { readonly folder: SidebarProjectSnapshot }) {
  return (
    <span className="flex" style={{ width: MARK_SIZE, height: MARK_SIZE }}>
      <ProjectFavicon project={props.folder} className="size-full" fallbackIcon={FolderIcon} />
    </span>
  );
}

function AutomaticFolderMark(props: {
  readonly folder: SidebarProjectSnapshot;
  readonly projects: ReadonlyArray<EnvironmentThreadShell>;
}) {
  const drawn = useAtomValue(
    folderTileAtom(folderTileSource(props.folder.displayName, props.folder, props.projects)),
  );
  return drawn === null ? (
    <BareFolderIcon folder={props.folder} />
  ) : (
    <SprintTileMark tile={drawn.tile} monogram={drawn.monogram} size={MARK_SIZE} />
  );
}

/** Null, not a component drawing nothing, for the No folder workspace, so the header can draw its
    folder icon instead. */
export function folderHeaderTile(
  folder: SidebarProjectSnapshot | null,
  projectsIn: ReturnType<typeof folderProjects>,
): ReactNode {
  if (folder === null || folder.isScratch) return null;
  // A picked emoji, symbol or letters is not artwork, so no tile is made from it.
  return folder.projectIcon == null ? (
    <AutomaticFolderMark folder={folder} projects={projectsIn(folder.memberProjects)} />
  ) : (
    <BareFolderIcon folder={folder} />
  );
}
