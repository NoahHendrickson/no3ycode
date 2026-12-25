/**
 * The header over a folder's threads, or over ungrouped ones below other sections — see
 * `.fork/customizations.yaml#no3y-thread-grouping`.
 */
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon";
import { useAtomValue } from "@effect/atom-react";
import { folderTileSource } from "@t3tools/client-runtime/fork-folder-tile";
import type { HomeProjectScope } from "@t3tools/client-runtime/state/home-project-scopes";
import { memo } from "react";

import { ProjectFavicon } from "../src/components/ProjectFavicon";
import { ThreadGroupIcon } from "../src/features/threads/ThreadGroupEditSheet";
import type { No3yThreadGroupHeaderItem, No3yThreadGroupKey } from "./mobileStatusGrouping";
import { no3yFolderProjectsAtom, no3yFolderTileAtom } from "./no3yFolderTile";
import { No3ySprintTileMark } from "./No3ySprintTile";
import { No3ySectionLabel } from "./No3yStatusSectionHeader";

const FOLDER_TILE_SIZE = 16;

function BareFolderIcon({ folder }: { readonly folder: HomeProjectScope }) {
  const project = folder.representative;
  return (
    <ProjectFavicon
      environmentId={project.environmentId}
      faviconPath={project.faviconPath}
      projectTitle={folder.title}
      workspaceRoot={project.workspaceRoot}
      size={FOLDER_TILE_SIZE}
    />
  );
}

function AutomaticFolderTile({ folder }: { readonly folder: HomeProjectScope }) {
  const projects = useAtomValue(no3yFolderProjectsAtom)(folder.projects);
  const drawn = useAtomValue(
    no3yFolderTileAtom(folderTileSource(folder.title, folder.representative, projects)),
  );
  return drawn === null ? (
    <BareFolderIcon folder={folder} />
  ) : (
    <No3ySprintTileMark tile={drawn.tile} monogram={drawn.monogram} size={FOLDER_TILE_SIZE} />
  );
}

export const No3yThreadGroupHeader = memo(function No3yThreadGroupHeader(props: {
  readonly item: No3yThreadGroupHeaderItem;
  readonly onToggle: (section: No3yThreadGroupKey) => void;
}) {
  const { item } = props;
  const folder = item.folder?.representative.isScratch ? null : item.folder;
  // A picked emoji, symbol or letters is not artwork, so no tile is made from it.
  const icon = folder?.representative.projectIcon;
  const tile = !folder ? undefined : icon ? (
    <ThreadGroupIcon icon={icon} size={FOLDER_TILE_SIZE} />
  ) : (
    <AutomaticFolderTile folder={folder} />
  );
  return (
    <No3ySectionLabel
      label={item.title}
      tile={tile}
      icon={tile || item.section === "threads" ? undefined : Folder01Icon}
      count={item.count}
      unit="thread"
      isFirst={item.isFirst}
      collapsed={item.collapsed}
      onPress={() => props.onToggle(item.section)}
    />
  );
});
