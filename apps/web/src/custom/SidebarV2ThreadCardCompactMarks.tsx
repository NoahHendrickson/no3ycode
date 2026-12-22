/**
 * The pieces a compact thread card adds to its single line — see
 * `.fork/customizations.yaml#sidebar-v2-compact-cards`.
 *
 * Presentational only, with the PR badge and terminal glyph as slots, for the
 * same reason as `SidebarV2ThreadCardMeta`: no row state crosses the seam.
 */
import type { ComponentProps, ReactNode } from "react";

import { ProjectFavicon, type ProjectFaviconProject } from "~/components/ProjectFavicon";

import { CloudIcon } from "./icons/lucide-hugeicons";
import { SidebarV2ProjectFolderMark } from "./SidebarV2ThreadCardMeta";
import { ThreadMachineLabel } from "./ThreadMachine";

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

/**
 * Where a one-line card's thread runs, directly left of its status mark (owner, 2026-12-22), so
 * the two line up down the list with or without a PR. A laptop on every local row adds little
 * until there are several saved machines, so with one only a remote row draws its cloud.
 */
export function SidebarV2ThreadCardMachineMark(props: {
  readonly machine: ComponentProps<typeof ThreadMachineLabel>["machine"];
  readonly isRemote: boolean;
}) {
  if (props.machine === null && !props.isRemote) return null;
  return (
    <span
      data-testid="sidebar-v2-card-machine-mark"
      data-fork-thread-card-meta=""
      className="flex shrink-0 items-center text-sidebar-meta text-muted-foreground"
    >
      {props.machine ? (
        <ThreadMachineLabel iconLast machine={props.machine} mode="fit" />
      ) : (
        <>
          <span className="sr-only">Remote</span>
          <CloudIcon aria-hidden className="size-3 shrink-0" />
        </>
      )}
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
