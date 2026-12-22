/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * Settings › Folders with no folder picked: every folder with its icon, where that comes from, and
 * its projects' tiles — see `.fork/customizations.yaml#fork-folder-icons`.
 */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { type ReactNode, useState } from "react";

import { ProjectFavicon } from "~/components/ProjectFavicon";
import { ITEM_ROW_CLASSNAME } from "~/components/settings/itemRows";
import { scopeProjectSettingsGroup } from "~/components/settings/ProjectSettingsPanel.logic";
import { SettingsSection } from "~/components/settings/settingsLayout";
import { useSettingsScope } from "~/components/settings/SettingsScopeContext";
import {
  countProjectDisplayNames,
  projectScopeMenuGroups,
  selectProjectAxis,
  settingsScopeProjectMachines,
} from "~/components/settings/settingsScopeAxis";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { observeIntersection } from "~/lib/observeIntersection";
import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useEnvironments } from "~/state/environments";
import { textDirection } from "~/textDirection";

import { ChevronRightIcon } from "../icons/lucide-hugeicons";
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
  const folders = projectScopeMenuGroups(groups, search).map((group) =>
    search.machine === undefined
      ? group
      : scopeProjectSettingsGroup(
          group,
          group.memberProjects.filter((member) => member.environmentId === search.machine),
        ),
  );
  const nameCounts = countProjectDisplayNames(folders);
  const customCount = folders.filter(hasCustomFolderIcon).length;
  return (
    <SettingsSection
      title={props.title}
      description={customCount === 0 ? undefined : `${customCount} with a custom icon`}
    >
      {folders.map((folder) => (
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
}) {
  const { folder, projects } = props;
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  const source = useFolderIconSource(folder, seen);
  const detail = [...props.notes, source].join(" · ");
  const more = projects.length - MAX_ROW_TILES;
  const moreNarrow = projects.length - MAX_NARROW_ROW_TILES;
  return (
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
        ITEM_ROW_CLASSNAME,
        // oxlint-disable-next-line shadcn/no-arbitrary-values -- an off-screen row's placeholder height for content-visibility
        "[contain-intrinsic-size:auto_4rem] [content-visibility:auto]",
        "flex w-full min-w-0 cursor-pointer items-center gap-3 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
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
}
