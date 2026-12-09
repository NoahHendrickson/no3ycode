/**
 * A server thread's project and branch, read-only, in the composer's context
 * row — see `.fork/customizations.yaml#fork-composer-shell`.
 *
 * Upstream drops the context strip once a thread starts (unless "Composer
 * context" is on), leaving the project and branch only in the details card.
 * Both are pinned by then, so this repeats them as plain chips: no menus, and
 * no workspace-mode label. The worktree mark replaces the branch glyph when
 * the thread runs in a worktree, as on the sidebar card. The spans carry
 * `data-fork-context-chip`, so the row's CSS paints them like the draft's
 * interactive chips.
 */
import type { EnvironmentPresentation } from "@t3tools/client-runtime/connection";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  type EnvironmentId,
  type EnvironmentMachineKind,
  resolveEnvironmentMachineKind,
} from "@t3tools/contracts";
import type { KeyboardEvent, MouseEvent } from "react";

import { resolveBranchToolbarValue, type EnvMode } from "~/components/BranchToolbar.logic";
import { EnvironmentMachineIcon } from "~/components/EnvironmentMachineIcon";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { readLocalApi } from "~/localApi";

import { projectBranchUrl } from "./branchLinks";
import { READ_ONLY_CONTEXT_CHIP_CLASS_NAME } from "./composerContextStrip";
import { copyBranchLink, copyBranchReference } from "./copyBranchReference";
import { FolderIcon, GitBranchIcon } from "./icons/lucide-hugeicons";
import { WorktreeIcon } from "./icons/WorktreeIcon";

/**
 * The branch the readout names: the value BranchToolbar's strip would show.
 * A worktree thread keeps its saved branch even when the directory is gone and
 * git status reports no repo, matching the strip's own predicates.
 */
export function resolveThreadContextBranch(input: {
  readonly isGitRepo: boolean;
  readonly envMode: EnvMode;
  readonly activeWorktreePath: string | null;
  readonly activeThreadBranch: string | null;
  readonly currentGitBranch: string | null;
}): string | null {
  if (!input.isGitRepo && input.activeWorktreePath === null) return null;
  // Outside a repository the checkout has no branch to read, so the saved one stands;
  // a null branch inside one is a detached HEAD.
  return resolveBranchToolbarValue({
    ...input,
    currentGitBranch: input.isGitRepo ? input.currentGitBranch : undefined,
  });
}

export interface ThreadContextEnvironment {
  readonly label: string;
  readonly machine: EnvironmentMachineKind;
}

/** The machine a thread runs on, named only once more than one machine is linked. */
export function resolveThreadContextEnvironment(
  environments: readonly (Pick<EnvironmentPresentation, "serverConfig"> & {
    readonly environmentId: EnvironmentId;
    readonly label: string;
  })[],
  environmentId: EnvironmentId,
): ThreadContextEnvironment | null {
  if (environments.length < 2) return null;
  const environment = environments.find((candidate) => candidate.environmentId === environmentId);
  return environment
    ? { label: environment.label, machine: resolveEnvironmentMachineKind(environment.serverConfig) }
    : null;
}

export type ThreadContextReadoutVariant = "project-and-branch" | "branch";

/**
 * A thread in the main column names its project and branch. An embedded one (opened in a sprint's,
 * coordinator's or workflow's panel) names only its branch, since its host shows the project; a
 * side chat works in its parent's checkout, so it names nothing, as upstream hides its strip there.
 */
export function threadContextReadoutVariant(input: {
  readonly embedded: boolean;
  readonly sideChat: boolean;
  readonly branch: string | null;
}): ThreadContextReadoutVariant | null {
  if (!input.embedded) return "project-and-branch";
  return !input.sideChat && input.branch !== null ? "branch" : null;
}

export function ThreadContextReadout(props: {
  readonly project: Pick<EnvironmentProject, "title" | "repositoryIdentity">;
  /** From resolveThreadContextBranch. */
  readonly branch: string | null;
  readonly inWorktree: boolean;
  readonly variant: ThreadContextReadoutVariant;
  /** From resolveThreadContextEnvironment. */
  readonly environment?: ThreadContextEnvironment | null;
}) {
  const { environment } = props;
  const { branch } = props;
  const BranchIcon = props.inWorktree ? WorktreeIcon : GitBranchIcon;
  const branchUrl = branch ? projectBranchUrl(props.project.repositoryIdentity, branch) : null;
  const copyBranch = () => {
    if (branch) copyBranchReference({ branch, url: branchUrl });
  };
  const onBranchKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    copyBranch();
  };
  const onBranchContextMenu = (event: MouseEvent) => {
    const api = readLocalApi();
    if (!branch || !api) return;
    event.preventDefault();
    event.stopPropagation();
    const link = branchUrl;
    void api.contextMenu
      .show(
        [
          { id: "copy-branch-name" as const, label: "Copy branch name", icon: "copy" },
          ...(link
            ? [{ id: "copy-branch-link" as const, label: "Copy branch link", icon: "copy" }]
            : []),
        ],
        { x: event.clientX, y: event.clientY },
      )
      .then((action) => {
        if (action === "copy-branch-name") copyBranchReference({ branch, url: null });
        if (action === "copy-branch-link" && link) copyBranchLink(link);
      });
  };
  return (
    <>
      {environment ? (
        <SharedTooltipTrigger
          render={
            <span
              data-fork-context-chip="environment"
              data-composer-context-control
              data-testid="thread-environment-readout"
              className={`${READ_ONLY_CONTEXT_CHIP_CLASS_NAME} max-w-48 shrink-0`}
            />
          }
          label={environment.label}
        >
          <EnvironmentMachineIcon kind={environment.machine} className="size-3 shrink-0" />
          <span className="min-w-0 truncate @max-[560px]/composer-surface:sr-only">
            {environment.label}
          </span>
        </SharedTooltipTrigger>
      ) : null}
      {props.variant === "branch" ? null : (
        <span
          data-fork-context-chip="project"
          data-composer-context-control
          data-testid="thread-project-readout"
          className={`${READ_ONLY_CONTEXT_CHIP_CLASS_NAME} max-w-72 shrink-0`}
        >
          <FolderIcon className="size-3 shrink-0" />
          <span className="min-w-0 truncate">{props.project.title}</span>
        </span>
      )}
      {branch ? (
        // A span, not a button: the row's CSS gives buttons a hover fill that would replace the chip's.
        <span
          role="button"
          tabIndex={0}
          aria-label={branchUrl !== null ? `Copy link to ${branch}` : `Copy branch name ${branch}`}
          data-fork-context-chip
          data-composer-context-control
          data-fork-branch-link-chip
          data-testid="thread-branch-readout"
          className={READ_ONLY_CONTEXT_CHIP_CLASS_NAME}
          onClick={copyBranch}
          onKeyDown={onBranchKeyDown}
          onContextMenu={onBranchContextMenu}
        >
          <BranchIcon className="size-3 shrink-0" />
          <span className="min-w-0 truncate">{branch}</span>
        </span>
      ) : null}
    </>
  );
}
