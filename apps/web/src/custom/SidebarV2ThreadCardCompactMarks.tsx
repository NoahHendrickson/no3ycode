/**
 * The pieces a compact thread card adds to its single line — see
 * `.fork/customizations.yaml#sidebar-v2-compact-cards`.
 *
 * Presentational only, with the PR badge and terminal glyph as slots, for the
 * same reason as `SidebarV2ThreadCardMeta`: no row state crosses the seam.
 */
import type { ReactNode } from "react";

import { ProjectFavicon, type ProjectFaviconProject } from "~/components/ProjectFavicon";

import { SidebarV2ProjectFolderMark } from "./SidebarV2ThreadCardMeta";

export interface SidebarV2ThreadCardCompactMarksProps {
  /** Required slots, so a call site has to say `null` out loud — see
      `SidebarV2ThreadCardMetaProps.terminalSlot`. */
  readonly terminalSlot: ReactNode;
  readonly prSlot: ReactNode;
}

export function SidebarV2ThreadCardCompactMarks(props: SidebarV2ThreadCardCompactMarksProps) {
  return (
    // data-fork-thread-card-meta: the same palette hook as the repo line, so
    // Glass inks these marks the way it inks the line they stand in for.
    <span
      data-testid="sidebar-v2-card-compact-marks"
      data-fork-thread-card-meta=""
      className="flex shrink-0 items-center gap-1.5 text-sidebar-meta text-muted-foreground empty:hidden"
    >
      {props.terminalSlot ?? null}
      {props.prSlot ?? null}
    </span>
  );
}

export function SidebarV2CompactCardLead(props: {
  readonly project: ProjectFaviconProject | null;
  /** Projects whose icons a checkout without its own tries, in order. */
  readonly fallbackProjects?: ReadonlyArray<ProjectFaviconProject>;
}) {
  return props.project ? (
    <ProjectFavicon
      project={props.project}
      fallbackProjects={props.fallbackProjects ?? []}
      className="size-4"
    />
  ) : (
    <SidebarV2ProjectFolderMark className="size-4 shrink-0 text-muted-foreground" />
  );
}
