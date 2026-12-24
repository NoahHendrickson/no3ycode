/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * Settings › Folders with no folder picked: every folder with its icon, where that comes from, and
 * its projects' tiles — see `.fork/customizations.yaml#fork-folder-icons`.
 */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { type ReactNode, useState } from "react";

import { ProjectFavicon } from "~/components/ProjectFavicon";
import { scopeProjectSettingsGroup } from "~/components/settings/ProjectSettingsPanel.logic";
import { SettingsSection } from "~/components/settings/settingsLayout";
import { useSettingsScope } from "~/components/settings/SettingsScopeContext";
import {
  countProjectDisplayNames,
  projectScopeMenuGroups,
  selectProjectAxis,
  settingsScopeProjectMachines,
} from "~/components/settings/settingsScopeAxis";
import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { useRemoveProjectMembers } from "~/hooks/useRemoveProjectMembers";
import { observeIntersection } from "~/lib/observeIntersection";
import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useEnvironments } from "~/state/environments";
import { useEnvironmentsWithScope } from "~/state/session";
import { textDirection } from "~/textDirection";

import { ChevronRightIcon, Trash2Icon } from "../icons/lucide-hugeicons";
import { SprintTile } from "../sprints/SprintTile";
import { CustomIconBadge, hasCustomFolderIcon, useFolderIconSource } from "./folderIcon";
import { useFolderProjects } from "./folderProjects";

const ROW_TILE_HEIGHT = 24;
/** More projects than this end in a count, so the name keeps its room. */
const MAX_ROW_TILES = 4;
const MAX_NARROW_ROW_TILES = 2;

export function FolderIconList(props: { readonly title: ReactNode }) {
  const { search, groups, selectScope } = useSettingsScope();
  const { environments } = useEnvironments();
  const projectsIn = useFolderProjects();
  const removeProjectMembers = useRemoveProjectMembers();
  const listed = projectScopeMenuGroups(groups, search).map((group) => {
    const members = group.memberProjects.filter(
      (member) => search.machine === undefined || member.environmentId === search.machine,
    );
    return {
      group,
      members,
      folder: search.machine === undefined ? group : scopeProjectSettingsGroup(group, members),
    };
  });
  const folders = listed.map(({ folder }) => folder);
  const editableIds = useEnvironmentsWithScope(
    folders.flatMap((folder) => folder.memberProjects),
    AuthOrchestrationOperateScope,
  );
  const nameCounts = countProjectDisplayNames(folders);
  const customCount = folders.filter(hasCustomFolderIcon).length;
  return (
    <SettingsSection
      title={props.title}
      description={customCount === 0 ? undefined : `${customCount} with a custom icon`}
    >
      {listed.map(({ group, members, folder }) => (
        <FolderIconListItem
          key={folder.projectKey}
          folder={folder}
          notes={[
            ...(folder.archived ? ["Archived"] : []),
            ...((nameCounts.get(folder.displayName) ?? 0) > 1
              ? [...settingsScopeProjectMachines(folder, environments), folder.workspaceRoot]
              : []),
          ]}
          projects={projectsIn(folder.memberProjects)}
          onOpen={() => selectScope(selectProjectAxis(search, folder.projectKey))}
          removeLabel={
            !members.every((member) => editableIds.has(member.environmentId))
              ? null
              : members.length < group.memberProjects.length
                ? "Remove checkout"
                : "Remove folder"
          }
          onRemove={() => void removeProjectMembers(members, folder, group.memberProjects)}
        />
      ))}
    </SettingsSection>
  );
}

function FolderIconListItem(props: {
  readonly folder: SidebarProjectSnapshot;
  /** What tells this folder apart, before where its icon comes from. */
  readonly notes: ReadonlyArray<string>;
  readonly projects: ReadonlyArray<EnvironmentThreadShell>;
  readonly onOpen: () => void;
  /** Null when this connection may not remove it. */
  readonly removeLabel: string | null;
  readonly onRemove: () => void;
}) {
  const { folder, projects } = props;
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  const source = useFolderIconSource(folder, seen);
  const detail = [...props.notes, source].join(" · ");
  const more = projects.length - MAX_ROW_TILES;
  const moreNarrow = projects.length - MAX_NARROW_ROW_TILES;
  const row = (
    <button
      type="button"
      // The icon and the tiles are files read from the host, so rows out of view wait.
      ref={
        seen
          ? undefined
          : (node) => {
              if (node === null) return;
              return observeIntersection(node, (entry) => {
                if (entry.isIntersecting) setSeen(true);
              });
            }
      }
      className={cn(
        "px-3 py-3 sm:px-4",
        // oxlint-disable-next-line shadcn/no-arbitrary-values -- an off-screen row's placeholder height for content-visibility
        "[contain-intrinsic-size:auto_4rem] [content-visibility:auto]",
        "flex w-full min-w-0 flex-1 cursor-pointer items-center gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      )}
      onClick={props.onOpen}
    >
      <ProjectFavicon project={folder} className="size-7 shrink-0" defer />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <SharedTooltipTrigger
            render={
              <span
                className="min-w-0 truncate text-sm font-medium"
                dir={textDirection(folder.displayName)}
              />
            }
            label={folder.workspaceRoot}
          >
            {folder.displayName}
          </SharedTooltipTrigger>
          {hasCustomFolderIcon(folder) ? <CustomIconBadge custom /> : null}
        </span>
        <SharedTooltipTrigger
          render={<span className="truncate text-xs text-muted-foreground" />}
          label={detail}
        >
          {detail}
        </SharedTooltipTrigger>
      </span>
      {!seen || projects.length === 0 ? null : (
        <span className="flex shrink-0 items-center gap-1.5">
          {projects.slice(0, MAX_ROW_TILES).map((project, index) => (
            <SharedTooltipTrigger
              key={project.id}
              render={
                <span className={cn("flex", index >= MAX_NARROW_ROW_TILES && "max-sm:hidden")} />
              }
              label={project.title}
            >
              <SprintTile sprint={project} size={ROW_TILE_HEIGHT} />
            </SharedTooltipTrigger>
          ))}
          {more > 0 ? (
            <span className="text-xs text-muted-foreground tabular-nums max-sm:hidden">
              +{more}
            </span>
          ) : null}
          {moreNarrow > 0 ? (
            <span className="text-xs text-muted-foreground tabular-nums sm:hidden">
              +{moreNarrow}
            </span>
          ) : null}
        </span>
      )}
      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
  return (
    <div className="flex items-center overflow-hidden first:rounded-t-xl last:rounded-b-xl hover:bg-accent/50">
      {row}
      {props.removeLabel === null ? null : (
        <span className="flex shrink-0 pe-3">
          <SharedTooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost-destructive"
                aria-label={`Remove ${folder.displayName}`}
                onClick={props.onRemove}
              />
            }
            label={props.removeLabel}
          >
            <Trash2Icon />
          </SharedTooltipTrigger>
        </span>
      )}
    </div>
  );
}
