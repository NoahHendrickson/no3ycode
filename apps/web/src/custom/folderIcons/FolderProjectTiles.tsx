/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/** A folder's settings page: the tiles of the projects based in it, each changed in place — see
 * `.fork/customizations.yaml#fork-folder-icons`. */
import type { SprintTileDrawn } from "@t3tools/client-runtime/fork-sprint-tile";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { AuthFilesystemWriteScope } from "@t3tools/contracts";
import { projectMonogram } from "@t3tools/shared/projectMonogram";

import {
  SettingResetButton,
  SettingsRow,
  SettingsSection,
} from "~/components/settings/settingsLayout";
import { Button } from "~/components/ui/button";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useEnvironmentScope } from "~/state/session";

import { SprintTileMark, useSprintTileDrawn } from "../sprints/SprintTile";
import { SprintTilePicker, useSaveSprintTile, useTileSaving } from "../sprints/SprintTilePicker";
import { CustomIconBadge } from "./folderIcon";
import { useFolderProjects } from "./folderProjects";

const SETTINGS_TILE_HEIGHT = 32;

export function FolderProjectTiles(props: { readonly folder: SidebarProjectSnapshot }) {
  const projects = useFolderProjects()(props.folder.memberProjects);
  if (projects.length === 0) return null;
  return (
    <SettingsSection
      title="Project tiles"
      description="Projects based in this folder make their tile from its icon."
    >
      {projects.map((project) => (
        <FolderProjectTileSetting
          key={`${project.environmentId}:${project.id}`}
          project={project}
        />
      ))}
    </SettingsSection>
  );
}

/** What the owner picked for a tile, or where an automatic one comes from. */
function tilePicks(tile: SprintTileDrawn): { readonly custom: boolean; readonly text: string } {
  const picks = [
    ...(tile.fill === undefined ? [] : ["own colour"]),
    ...(tile.markKind === undefined
      ? []
      : [tile.markKind === "art" ? "original art" : "white art"]),
    ...(tile.markScale === undefined ? [] : [`art at ${Math.round(tile.markScale * 100)}%`]),
  ].join(", ");
  if (picks !== "") return { custom: true, text: picks[0]!.toUpperCase() + picks.slice(1) };
  return {
    custom: false,
    text: tile.kind === "monogram" ? "The project's initials" : "Made from the folder icon",
  };
}

function FolderProjectTileSetting({ project }: { readonly project: EnvironmentThreadShell }) {
  const tile = useSprintTileDrawn(project);
  const monogram = projectMonogram(project.title);
  const canWrite = useEnvironmentScope(project.environmentId, AuthFilesystemWriteScope);
  const onChange = useSaveSprintTile(project);
  const { saving, save } = useTileSaving(onChange);
  const { custom, text } = tilePicks(tile);
  const editable = canWrite && onChange !== null;
  const button = (
    <Button
      size="sm"
      variant="outline"
      type="button"
      aria-label={`Change the tile of ${project.title}`}
      disabled={!editable}
    >
      Change tile
    </Button>
  );
  return (
    <SettingsRow
      title={
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate">{project.title}</span>
          <CustomIconBadge custom={custom} />
        </span>
      }
      description={text}
      resetAction={
        custom ? (
          <SettingResetButton
            ariaLabel={`Reset the tile of ${project.title} to automatic`}
            disabled={saving || !editable}
            onClick={() =>
              void save({ fill: undefined, markKind: undefined, markScale: undefined })
            }
          />
        ) : null
      }
      control={
        <div className="flex items-center gap-3">
          <SprintTileMark tile={tile} monogram={monogram} size={SETTINGS_TILE_HEIGHT} />
          {editable ? (
            <SprintTilePicker
              tile={tile}
              monogram={monogram}
              onChange={onChange}
              trigger={button}
            />
          ) : (
            button
          )}
        </div>
      }
    />
  );
}
