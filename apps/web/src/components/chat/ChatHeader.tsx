import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { contextMenuSourceOf } from "~/contextMenuSource";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  resolveProjectDisplayTitle,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { T, useGT, useMessages, Var } from "gt-react";
import { scratchProjectDefaultLabel } from "@t3tools/client-runtime/state/scratch-project-title";
import { ChevronDownIcon } from "lucide-react";
import {
  memo,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { flushSync } from "react-dom";
import { isTrailingDoubleClick } from "../Sidebar.logic";
import { toastManager } from "../ui/toast";
import { useThreadActionMenu } from "~/hooks/useThreadActionMenu";
import { readLocalApi } from "~/localApi";
import { useProjects } from "../../state/entities";
import { threadEnvironment } from "../../state/threads";
import { canShareWithGuestAtom } from "./guestShareAvailability";
import { shortcutLabelForCommand } from "../../keybindings";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useAtomValue } from "@effect/atom-react";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
  WorkspaceBreadcrumbText,
} from "../WorkspaceBreadcrumb";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { useClientSettings } from "../../hooks/useSettings";
import { GuestShareIndicator } from "./GuestShareControls";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
/* fork:begin fork-scheduled-runs-off-sidebar — see .fork/customizations.yaml#fork-scheduled-runs-off-sidebar */
import { AutomationRunBackButton } from "~/custom/scheduled/AutomationRunBackButton";
/* fork:end fork-scheduled-runs-off-sidebar */
/* fork:begin fork-stage-header — see .fork/customizations.yaml#fork-stage-header */
import { StageHeaderBackButton } from "~/custom/stageColumns/StageHeaderBackButton";
/* fork:end fork-stage-header */
/* fork:begin fork-bots — see .fork/customizations.yaml#fork-bots */
import { BotHeaderIcon } from "~/custom/bots/BotHeaderIcon";
import { useIsBotThread } from "~/custom/bots/useIsBotThread";
/* fork:end fork-bots */
/* fork:begin fork-project-thread-settings — see .fork/customizations.yaml#fork-project-thread-settings */
import { ProjectThreadHeaderSettings } from "~/custom/sprints/ProjectThreadSettings";
/* fork:end fork-project-thread-settings */

interface ChatHeaderProps {
  activeThreadEnvironmentId: EnvironmentId;
  activeThreadId: ThreadId;
  activeThreadTitle: string;
  /* fork:begin fork-thread-origin-dismiss — see .fork/customizations.yaml#fork-thread-origin-dismiss */
  activeThreadLinkOrigin?: React.ReactNode;
  /* fork:end fork-thread-origin-dismiss */
  isServerThread: boolean;
  activeProject: EnvironmentProject | null;
  /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
  hideProjectBreadcrumb?: boolean;
  /* fork:end fork-sprint-thread-split */
  /* fork:begin fork-stage-header — see .fork/customizations.yaml#fork-stage-header */
  parentThreadLink: { threadId: ThreadId; environmentId: EnvironmentId; title: string } | null;
  /* fork:end fork-stage-header */
  /** Where the thread came from: its parent, the thread it was forked from or that launched it. */
  originTitle: string | null;
  /** How it came from there, for the link's tooltip and accessible name. */
  originDescription: string | null;
  onOpenOrigin: () => void;
  /** The origin thread, for its own menu. Omitted when the thread came from a workflow run. */
  originThreadEnvironmentId?: EnvironmentId | undefined;
  originThreadId?: ThreadId | undefined;
  rightPanelOpen: boolean;
  /** Omitted where the project is a plain label: a thread pop-out starts no threads. */
  onNewThreadInProject?: (() => void) | undefined;
  onOpenProjectSettings?: (() => void) | undefined;
  onFindInThread?: ((threadRef: ScopedThreadRef) => void) | undefined;
}

function resolveRenameCommit(input: {
  readonly title: string;
  readonly originalTitle: string;
}): { action: "commit"; title: string } | { action: "reject-empty" } | { action: "noop" } {
  const trimmed = input.title.trim();
  if (trimmed.length === 0) return { action: "reject-empty" };
  if (trimmed === input.originalTitle) return { action: "noop" };
  return { action: "commit", title: trimmed };
}

export const ChatHeader = memo(function ChatHeader({
  activeThreadEnvironmentId,
  activeThreadId,
  activeThreadTitle,
  activeThreadLinkOrigin,
  isServerThread,
  activeProject,
  /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
  hideProjectBreadcrumb,
  /* fork:end fork-sprint-thread-split */
  /* fork:begin fork-stage-header — see .fork/customizations.yaml#fork-stage-header */
  parentThreadLink,
  /* fork:end fork-stage-header */
  originTitle,
  originDescription,
  onOpenOrigin,
  /* fork:begin fork-stage-columns — see .fork/customizations.yaml#fork-stage-columns
     It only chose the room held for window-pinned controls (below). */
  rightPanelOpen: _rightPanelOpen,
  /* fork:end fork-stage-columns */
  originThreadEnvironmentId,
  originThreadId,
  onNewThreadInProject,
  onOpenProjectSettings,
  onFindInThread,
}: ChatHeaderProps) {
  const gt = useGT();
  const m = useMessages();
  const projects = useProjects();
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const activeProjectName = activeProject
    ? (scratchProjectDefaultLabel(activeProject, m) ??
      resolveProjectDisplayTitle(activeProject, projects, projectGroupingSettings))
    : undefined;
  const activeProjectCwd = activeProject?.workspaceRoot ?? null;
  const interfaceFont = useClientSettings((settings) => settings.fontFamilySans);
  const breadcrumbContainerRef = useRef<HTMLDivElement>(null);
  const [collapseParentTitle, setCollapseParentTitle] = useState(false);
  const activeThreadRef = scopeThreadRef(activeThreadEnvironmentId, activeThreadId);
  const canOperateThread = useEnvironmentScope(
    activeThreadEnvironmentId,
    AuthOrchestrationOperateScope,
  );
  const canShareWithGuest = useAtomValue(canShareWithGuestAtom(activeThreadEnvironmentId));
  const originThreadRef =
    originThreadEnvironmentId !== undefined && originThreadId !== undefined
      ? scopeThreadRef(originThreadEnvironmentId, originThreadId)
      : null;
  const canShareOriginWithGuest = useAtomValue(
    canShareWithGuestAtom(originThreadEnvironmentId ?? activeThreadEnvironmentId),
  );
  /* fork:begin fork-bots — see .fork/customizations.yaml#fork-bots */
  const isBotThread = useIsBotThread(activeThreadRef);
  /* fork:end fork-bots */
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const [renaming, setRenaming] = useState<{
    threadId: ThreadId;
    environmentId: EnvironmentId;
    title: string;
  } | null>(null);
  if (
    renaming !== null &&
    (renaming.threadId !== activeThreadId ||
      renaming.environmentId !== activeThreadEnvironmentId ||
      !canOperateThread)
  ) {
    setRenaming(null);
  }
  const renamingTitle =
    canOperateThread &&
    renaming?.threadId === activeThreadId &&
    renaming.environmentId === activeThreadEnvironmentId
      ? renaming.title
      : null;
  const isRenamingTitle = renamingTitle !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the breadcrumb list DOM via ResizeObserver, a frame and font loads to collapse the parent title
  useEffect(() => {
    const list = breadcrumbContainerRef.current?.querySelector("ol");
    if (!list || originTitle === null) return;
    const measure = () => {
      const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
      const width = Array.from(list.children).reduce(
        (total, item) => {
          const label = item.querySelector('[data-slot="workspace-breadcrumb-text"]');
          const ellipsis = item.querySelector("[data-parent-breadcrumb-ellipsis]");
          return (
            total +
            (item.firstElementChild?.getBoundingClientRect().width ?? 0) +
            (label && getComputedStyle(label).maxWidth === "none"
              ? label.scrollWidth - label.clientWidth
              : 0) -
            (ellipsis?.getBoundingClientRect().width ?? 0)
          );
        },
        gap * (list.children.length - 1),
      );
      setCollapseParentTitle(width > list.clientWidth);
    };
    measure();
    const frame = requestAnimationFrame(measure);
    document.fonts.addEventListener("loadingdone", measure);
    const stopObserving = observeResize(list, measure);
    return () => {
      cancelAnimationFrame(frame);
      document.fonts.removeEventListener("loadingdone", measure);
      stopObserving();
    };
  }, [
    // Title, font and rename changes resize the breadcrumb text without resizing the list, so it re-measures.
    activeProjectName,
    activeThreadTitle,
    originTitle,
    interfaceFont,
    isRenamingTitle,
  ]);
  const renameCommittedRef = useRef(false);
  const titleButtonRef = useRef<HTMLButtonElement>(null);
  const startRename = () => {
    if (
      !isServerThread ||
      !readEnvironmentScope(activeThreadEnvironmentId, AuthOrchestrationOperateScope)
    )
      return;
    renameCommittedRef.current = false;
    setRenaming({
      environmentId: activeThreadEnvironmentId,
      threadId: activeThreadId,
      title: activeThreadTitle,
    });
  };
  const closeRename = () => {
    flushSync(() => setRenaming(null));
    titleButtonRef.current?.focus({ preventScroll: true });
  };
  const commitRename = (title: string) => {
    setRenaming(null);
    if (!readEnvironmentScope(activeThreadEnvironmentId, AuthOrchestrationOperateScope)) return;
    const resolution = resolveRenameCommit({
      title,
      originalTitle: renamingTitle ?? activeThreadTitle,
    });
    if (resolution.action === "reject-empty") {
      toastManager.add({ type: "warning", title: gt`Thread title cannot be empty` });
      return;
    }
    if (resolution.action === "noop") return;
    void updateThreadMetadata({
      environmentId: activeThreadEnvironmentId,
      input: { threadId: activeThreadId, title: resolution.title },
    }).then((result) => {
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add({
          type: "error",
          title: gt`Failed to rename thread`,
          description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
        });
      }
    });
  };
  const { openMenu, closeMenu } = useThreadActionMenu({
    threadRef: isServerThread ? activeThreadRef : null,
    projectCwd: activeProjectCwd,
    onStartRename: startRename,
    onFind: onFindInThread,
    canShareWithGuest,
    shortcutLabel: (command) => shortcutLabelForCommand(keybindings, command),
  });
  const { openMenu: openOriginMenu } = useThreadActionMenu({
    threadRef: originThreadRef,
    projectCwd: null,
    canShareWithGuest: canShareOriginWithGuest,
  });
  const handleOriginContextMenu = (event: ReactMouseEvent) => {
    // The header's own handler opens the current thread's menu.
    event.stopPropagation();
    if (originThreadRef === null) return;
    event.preventDefault();
    openOriginMenu({ x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
  };
  const openMenuFromTitle = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (isTrailingDoubleClick(event.detail)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    openMenu({ x: rect.left, y: rect.bottom + 4 }, contextMenuSourceOf(event));
  };
  // A native menu takes the second click, so only the in-page menu lets a double-click reach here.
  const handleTitleDoubleClick = (event: ReactMouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((event.target as HTMLElement).closest("[data-thread-title-chevron]") !== null) return;
    closeMenu();
    startRename();
  };
  const handleHeaderContextMenu = (event: ReactMouseEvent) => {
    if (renamingTitle !== null) return;
    if (!isServerThread && onOpenProjectSettings === undefined) return;
    event.preventDefault();
    if (!isServerThread) {
      const api = readLocalApi();
      if (!api) return;
      void api.contextMenu
        .show(
          [{ id: "project-settings", label: gt`Project settings`, icon: "settings" }],
          { x: event.clientX, y: event.clientY },
          contextMenuSourceOf(event),
        )
        .then((action) => {
          if (action === "project-settings") onOpenProjectSettings?.();
        });
      return;
    }
    openMenu({ x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
  };
  const handleRenameKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      renameCommittedRef.current = true;
      commitRename(event.currentTarget.value);
      closeRename();
    } else if (event.key === "Escape") {
      event.preventDefault();
      renameCommittedRef.current = true;
      closeRename();
    }
  };
  const projectLabel = activeProject ? (
    <WorkspaceBreadcrumbText className="max-w-40 text-sm font-normal">
      {activeProjectName}
    </WorkspaceBreadcrumbText>
  ) : null;
  return (
    <div
      ref={breadcrumbContainerRef}
      className={cn(
        "flex min-w-0 flex-1 items-center gap-2 sm:gap-3",
        /* fork:begin fork-stage-columns — see .fork/customizations.yaml#fork-stage-columns
           The panel controls follow the title in the header's flow, so no room is held for
           window-pinned ones (upstream: pr-10 beside an open right panel, else pr-24). */
        "pr-2",
        /* fork:end fork-stage-columns */
        /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
        hideProjectBreadcrumb && "min-w-12 @max-sm/project-header:min-w-8",
        /* fork:end fork-sprint-thread-split */
      )}
      onContextMenu={handleHeaderContextMenu}
    >
      {/* fork:begin fork-scheduled-runs-off-sidebar — see .fork/customizations.yaml#fork-scheduled-runs-off-sidebar */}
      <AutomationRunBackButton />
      {/* fork:end fork-scheduled-runs-off-sidebar */}
      {/* fork:begin fork-stage-header — see .fork/customizations.yaml#fork-stage-header
          Inlet hides the parent crumb, so the way back is a button beside the title. */}
      <StageHeaderBackButton
        parent={parentThreadLink}
        onOpen={onOpenOrigin}
        onContextMenu={handleOriginContextMenu}
      />
      {/* fork:end fork-stage-header */}
      <WorkspaceBreadcrumb
        ariaLabel={gt`Thread breadcrumb`}
        className="flex-1 overflow-clip [overflow-clip-margin:2px]"
      >
        {/* fork:begin fork-workspace-header — see .fork/customizations.yaml#fork-workspace-header
            Keep upstream's actionable breadcrumb and thread menu behavior, with
            both project and thread title at 14px regular and no duplicate favicon. */}
        {/* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */}
        {activeProject && !isBotThread && !hideProjectBreadcrumb ? (
          /* fork:end fork-sprint-thread-split */
          <>
            <WorkspaceBreadcrumbItem className="shrink">
              {onNewThreadInProject === undefined ? (
                <SharedTooltipTrigger
                  render={
                    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-muted-foreground" />
                  }
                  label={activeProjectName}
                >
                  {projectLabel}
                </SharedTooltipTrigger>
              ) : (
                <SharedTooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label={gt`New thread in ${{ project: activeProjectName }}`}
                      onClick={onNewThreadInProject}
                      className="inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      data-abandons-rename
                    />
                  }
                  label={
                    <>
                      <T>
                        New thread in <Var>{activeProjectName}</Var>
                      </T>
                    </>
                  }
                >
                  {projectLabel}
                </SharedTooltipTrigger>
              )}
            </WorkspaceBreadcrumbItem>
            <WorkspaceBreadcrumbSeparator>
              <WorkspaceBreadcrumbText>/</WorkspaceBreadcrumbText>
            </WorkspaceBreadcrumbSeparator>
          </>
        ) : null}
        {originTitle !== null ? (
          <>
            <WorkspaceBreadcrumbItem>
              <SharedTooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label={originDescription ?? originTitle}
                    onClick={onOpenOrigin}
                    onContextMenu={handleOriginContextMenu}
                    className="inline-flex min-w-0 max-w-full cursor-pointer items-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    data-abandons-rename
                  />
                }
                label={originDescription ?? originTitle}
              >
                <WorkspaceBreadcrumbText
                  aria-hidden
                  dir={textDirection(originTitle)}
                  className={cn("font-normal", collapseParentTitle && "w-0")}
                >
                  {originTitle}
                </WorkspaceBreadcrumbText>
                {collapseParentTitle ? (
                  <span aria-hidden data-parent-breadcrumb-ellipsis>
                    ...
                  </span>
                ) : null}
              </SharedTooltipTrigger>
            </WorkspaceBreadcrumbItem>
            <WorkspaceBreadcrumbSeparator>
              <WorkspaceBreadcrumbText>/</WorkspaceBreadcrumbText>
            </WorkspaceBreadcrumbSeparator>
          </>
        ) : null}
        <WorkspaceBreadcrumbItem current className="min-w-10 flex-1">
          {/* fork:begin fork-bots — see .fork/customizations.yaml#fork-bots */}
          {isServerThread ? <BotHeaderIcon threadRef={activeThreadRef} /> : null}
          {/* fork:end fork-bots */}
          {renamingTitle !== null ? (
            <input
              autoFocus
              dir="auto"
              aria-label={gt`Thread title`}
              className="min-w-0 flex-1 rounded-sm bg-transparent text-sm font-normal text-foreground outline-none ring-1 ring-inset ring-ring/50 focus:ring-ring"
              defaultValue={renamingTitle}
              onBlur={(event) => {
                if (renameCommittedRef.current) return;
                // Leaving by a breadcrumb button abandons an unfinished title; every other blur saves it.
                if (
                  event.relatedTarget instanceof HTMLElement &&
                  event.relatedTarget.closest("[data-abandons-rename]")
                ) {
                  setRenaming(null);
                  return;
                }
                commitRename(event.currentTarget.value);
              }}
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={handleRenameKeyDown}
            />
          ) : isServerThread ? (
            <SharedTooltipTrigger
              render={
                <button
                  ref={titleButtonRef}
                  type="button"
                  aria-label={gt`Thread actions for ${{ title: activeThreadTitle }}`}
                  aria-haspopup="menu"
                  onClick={openMenuFromTitle}
                  onDoubleClick={canOperateThread ? handleTitleDoubleClick : undefined}
                  className="group/thread-title inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1 rounded-sm text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                />
              }
              label={<div dir={textDirection(activeThreadTitle)}>{activeThreadTitle}</div>}
            >
              <h2
                className="min-w-0 text-sm font-normal text-foreground"
                dir={textDirection(activeThreadTitle)}
              >
                <WorkspaceBreadcrumbText>{activeThreadTitle}</WorkspaceBreadcrumbText>
              </h2>
              <ChevronDownIcon
                aria-hidden
                data-thread-title-chevron
                className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/thread-title:opacity-100 group-focus-visible/thread-title:opacity-100"
              />
            </SharedTooltipTrigger>
          ) : (
            <SharedTooltipTrigger
              render={
                <h2
                  aria-label={activeThreadTitle}
                  className="min-w-0 flex-1 text-sm font-normal text-foreground"
                  dir={textDirection(activeThreadTitle)}
                />
              }
              label={<div dir={textDirection(activeThreadTitle)}>{activeThreadTitle}</div>}
            >
              <WorkspaceBreadcrumbText>{activeThreadTitle}</WorkspaceBreadcrumbText>
            </SharedTooltipTrigger>
          )}
          {renamingTitle === null ? activeThreadLinkOrigin : null}
        </WorkspaceBreadcrumbItem>
        {/* fork:end fork-workspace-header */}
      </WorkspaceBreadcrumb>
      {/* fork:begin fork-project-thread-settings — see .fork/customizations.yaml#fork-project-thread-settings */}
      {isServerThread ? <ProjectThreadHeaderSettings threadRef={activeThreadRef} /> : null}
      {/* fork:end fork-project-thread-settings */}
      {isServerThread ? <GuestShareIndicator threadRef={activeThreadRef} /> : null}
    </div>
  );
});
