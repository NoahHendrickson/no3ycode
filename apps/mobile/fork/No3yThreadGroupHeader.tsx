/**
 * The header over a folder's threads, or over ungrouped ones below other sections — see
 * `.fork/customizations.yaml#no3y-thread-grouping`.
 */
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon";
import { useAtomValue } from "@effect/atom-react";
import type { HomeProjectScope } from "@t3tools/client-runtime/state/home-project-scopes";
import { memo } from "react";

import { ProjectFavicon } from "../src/components/ProjectFavicon";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { ThreadGroupIcon } from "../src/features/threads/ThreadGroupEditSheet";
import { flatGlassPalette } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";
import type { No3yThreadGroupHeaderItem, No3yThreadGroupKey } from "./mobileStatusGrouping";
import { no3yFolderTileAtom } from "./no3yFolderTile";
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
  const drawn = useAtomValue(no3yFolderTileAtom(folder));
  return drawn === null ? (
    <BareFolderIcon folder={folder} />
  ) : (
    <No3ySprintTileMark tile={drawn.tile} monogram={drawn.monogram} size={FOLDER_TILE_SIZE} />
  );
}

/** Leads No folder and Unknown folder. */
function FolderGlyph() {
  const { themeAppearance } = useAppearancePreferences();
  const { sectionInk } = flatGlassPalette(themeAppearance);
  return <HugeIcon icon={Folder01Icon} size={FOLDER_TILE_SIZE} color={sectionInk} />;
}

function GroupMark({ folder }: { readonly folder: HomeProjectScope | null }) {
  if (folder === null || folder.representative.isScratch) return <FolderGlyph />;
  // A picked emoji, symbol or letters is not artwork, so no tile is made from it.
  const icon = folder.representative.projectIcon;
  return icon ? (
    <ThreadGroupIcon icon={icon} size={FOLDER_TILE_SIZE} />
  ) : (
    <AutomaticFolderTile folder={folder} />
  );
}

export const No3yThreadGroupHeader = memo(function No3yThreadGroupHeader(props: {
  readonly item: No3yThreadGroupHeaderItem;
  readonly onToggle: (section: No3yThreadGroupKey) => void;
}) {
  const { item } = props;
  return (
    <No3ySectionLabel
      label={item.title}
      leading={item.section === "threads" ? undefined : <GroupMark folder={item.folder} />}
      count={item.count}
      unit="thread"
      isFirst={item.isFirst}
      collapsed={item.collapsed}
      onPress={() => props.onToggle(item.section)}
    />
  );
});
