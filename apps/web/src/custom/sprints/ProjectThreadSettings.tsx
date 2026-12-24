import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadParentOf } from "@t3tools/client-runtime/fork-bot-work-roster";
import { coordinatorSwitchOf } from "@t3tools/client-runtime/fork-coordinator-threads";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { type ReactNode, useRef, useState } from "react";

import { ComposerContextPermissions } from "~/components/ComposerContextPermissions";
import { cancelHeldComposerSend } from "~/components/chat/preparingComposerImages";
import { runtimeModeConfig } from "~/components/chat/runtimeModeConfig";
import { useApplyThreadModelPick } from "~/components/chat/useApplyThreadModelPick";
import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Input } from "~/components/ui/input";
import {
  Popover,
  PopoverClose,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/ui/popover";
import { composerTargetKey, useComposerDraftStore } from "~/composerDraftStore";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { useProject, useQuietThreadShell } from "~/state/entities";
import { ThreadMachineLabel, useThreadMachine } from "~/custom/ThreadMachine";
import { useEnvironment } from "~/state/environments";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";

import { closeBotThreadsPanel } from "../bots/botThreadsPanelStore";
import { BotThreadRowChips, useBotThreadRowChips } from "../bots/BotThreadRowChips";
import { useForkThreadModel } from "../forkThreadModel";
import { useSetCoordinator } from "../coordinator/useSetCoordinator";
import {
  CoordinatorIcon,
  PencilIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "../icons/lucide-hugeicons";
import { SidebarV2IconButton } from "../SidebarV2IconButton";
import { resolveSidebarV2CardStatus } from "../sidebarV2CardStatus";
import { SprintModelPicker } from "./SprintModelPicker";
import { useSprintModelChoices } from "./useSprintModelChoices";

export function ProjectThreadHeaderSettings({ threadRef }: { threadRef: ScopedThreadRef }) {
  const thread = useQuietThreadShell(threadRef);
  return thread && <ProjectThreadSettings thread={thread} inChat />;
}

export function ProjectThreadSettings({
  thread,
  inChat = false,
  row = false,
}: {
  thread: EnvironmentThreadShell;
  inChat?: boolean;
  row?: boolean;
}) {
  const gt = useGT();
  const anchor = useRef<HTMLSpanElement>(null);
  const parent = threadParentOf(thread);
  if (parent?.kind !== "bot" || thread.source.delegatedFrom != null) return null;
  return (
    <Popover>
      <span
        ref={anchor}
        className={
          row
            ? "flex h-4 shrink-0 items-center pointer-fine:not-group-hover/bot-row:not-focus-within:not-has-data-popup-open:sr-only"
            : "flex shrink-0 [-webkit-app-region:no-drag]"
        }
      >
        <SharedTooltipTrigger
          label={gt`Thread settings`}
          render={
            <PopoverTrigger
              render={
                row ? (
                  <SidebarV2IconButton />
                ) : (
                  <Button type="button" variant="ghost" size="icon-sm" />
                )
              }
              aria-label={gt`Thread settings`}
              onClick={(event) => event.stopPropagation()}
            />
          }
        >
          <SlidersHorizontalIcon className="size-4" />
        </SharedTooltipTrigger>
      </span>
      <PopoverPopup
        align="end"
        padding="none"
        initialFocus={false}
        anchor={row ? () => anchor.current?.closest('[role="button"]') ?? null : undefined}
      >
        <ThreadSettingsContent thread={thread} owner={parent} inChat={inChat} />
      </PopoverPopup>
    </Popover>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-3">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      {typeof children === "string" ? (
        <SharedTooltipTrigger label={children} render={<span className="min-w-0 truncate" />}>
          {children}
        </SharedTooltipTrigger>
      ) : (
        <div className="min-w-0 truncate">{children}</div>
      )}
    </div>
  );
}

function ThreadSettingsContent({
  thread,
  owner,
  inChat,
}: {
  thread: EnvironmentThreadShell;
  owner: ScopedThreadRef;
  inChat: boolean;
}) {
  const gt = useGT();
  const messages = useMessages();
  const { environmentId, projectId, id, title } = thread;
  const ref = scopeThreadRef(environmentId, id);
  const lead = useQuietThreadShell(owner);
  const folder = useProject(scopeProjectRef(environmentId, projectId));
  const machine = useEnvironment(environmentId);
  const indicator = useThreadMachine(environmentId);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const update = useOrchestrationCommand(threadEnvironment.updateMetadata);
  const [name, setName] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const setCoordinator = useSetCoordinator();
  const direction = coordinatorSwitchOf(thread.source);
  const navigate = useNavigate();
  const chips = useBotThreadRowChips(thread, environmentId);
  const openPr = useOpenPrLink(ref);
  const status = resolveSidebarV2CardStatus(thread, {
    lastVisitedAt: thread.lastVisitedAt ?? undefined,
    wokeAt: null,
  });
  const draft = useComposerDraftStore((store) => store.getComposerDraft(ref));
  const pick =
    draft?.modelSelectionExplicit && draft.activeProvider
      ? draft.modelSelectionByProvider[draft.activeProvider]
      : null;
  const selection = pick ?? thread.modelSelection;
  const model = useForkThreadModel({ environmentId, modelSelection: selection, runtime: null });
  const runtimeMode = draft?.runtimeMode ?? thread.runtimeMode;
  const choices = useSprintModelChoices(environmentId, projectId, () => selection);
  const entries = choices.instanceEntries.filter(
    (entry) => entry.instanceId === selection.instanceId,
  );
  const applyModel = useApplyThreadModelPick();
  const rename = async () => {
    const value = name?.replace(/\s+/g, " ").trim();
    if (value && value !== title) {
      const result = await update({ environmentId, input: { threadId: id, title: value } });
      if (result._tag !== "Success") return;
    }
    setName(null);
  };
  return (
    <div
      className="w-88 max-w-full divide-y divide-border text-sidebar-label"
      data-fork-project-thread-settings=""
    >
      <div className="flex items-center gap-1 px-3 py-2">
        {name === null ? (
          <>
            <div className="min-w-0 flex-1">
              <PopoverTitle>
                <SharedTooltipTrigger
                  label={title}
                  render={<span className="block truncate py-1" />}
                >
                  {title}
                </SharedTooltipTrigger>
              </PopoverTitle>
              <span className="block truncate text-muted-foreground">
                {lead?.title ?? gt`Lead unavailable`} ·{" "}
                {status.topStatus?.label ??
                  (status.kind === "connection" ? status.status : gt`Idle`)}
              </span>
            </div>
            {canOperate && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={gt`Rename thread`}
                onClick={() => setName(title)}
              >
                <PencilIcon />
              </Button>
            )}
          </>
        ) : (
          <Input
            autoFocus
            aria-label={gt`Thread name`}
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => void rename()}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                event.stopPropagation();
                setName(null);
              }
            }}
          />
        )}
        <PopoverClose render={<Button variant="ghost" size="icon-sm" aria-label={gt`Close`} />}>
          <XIcon />
        </PopoverClose>
      </div>
      <div className="px-3 py-2">
        <Detail label={gt`Model`}>
          {!canOperate || entries.length === 0 ? (
            model.label
          ) : (
            <SprintModelPicker
              environmentId={environmentId}
              instanceEntries={entries}
              modelOptionsByInstance={choices.modelOptionsByInstance}
              selection={selection}
              disabled={selection.instanceId !== thread.modelSelection.instanceId}
              onChange={(next) => {
                cancelHeldComposerSend(composerTargetKey(ref));
                useComposerDraftStore
                  .getState()
                  .setModelSelection(ref, next, { explicit: true, replaceOptions: true });
                void applyModel(ref);
              }}
            />
          )}
        </Detail>
        <Detail label={gt`Access`}>
          {canOperate && entries[0] ? (
            <ComposerContextPermissions
              environmentId={environmentId}
              instanceId={selection.instanceId}
              runtimeMode={runtimeMode}
              supportedRuntimeModes={entries[0].snapshot.supportedRuntimeModes}
              cwd={thread.worktreePath ?? folder?.workspaceRoot ?? null}
              onRuntimeModeChange={(mode) => {
                cancelHeldComposerSend(composerTargetKey(ref));
                useComposerDraftStore.getState().setRuntimeMode(ref, mode);
              }}
            />
          ) : (
            messages(runtimeModeConfig[runtimeMode].label)
          )}
        </Detail>
        {draft?.runtimeMode && draft.runtimeMode !== thread.runtimeMode && (
          <p className="text-muted-foreground">{gt`Access changes on your next send.`}</p>
        )}
      </div>
      <div className="px-3 py-2">
        <Detail label={gt`Machine`}>
          {indicator ? (
            <ThreadMachineLabel tooltip machine={indicator} mode="name" />
          ) : (
            (machine?.label ?? environmentId)
          )}
        </Detail>
        <Detail label={gt`Folder`}>{folder?.title ?? projectId}</Detail>
        {thread.branch && <Detail label={gt`Branch`}>{thread.branch}</Detail>}
        <Detail label={gt`Worktree`}>{thread.worktreePath ?? gt`Main checkout`}</Detail>
        {chips.length > 0 && (
          <Detail label={gt`Pull requests`}>
            <BotThreadRowChips chips={chips} className="flex flex-wrap gap-1" onOpen={openPr} />
          </Detail>
        )}
      </div>
      <div className="space-y-2 px-3 py-3">
        <p className="text-muted-foreground">
          {direction === "stop"
            ? gt`This thread delegates tasks and still reports to ${{ name: lead?.title ?? gt`the lead` }}.`
            : gt`Let this thread delegate tasks while it keeps reporting to ${{ name: lead?.title ?? gt`the lead` }}.`}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {direction && (
            <Button
              size="sm"
              variant="outline"
              disabled={!canOperate || switching || thread.archivedAt !== null}
              onClick={() => {
                setSwitching(true);
                void setCoordinator(thread, direction === "start").finally(() =>
                  setSwitching(false),
                );
              }}
            >
              <CoordinatorIcon />
              {direction === "start" ? gt`Make coordinator` : gt`Stop coordinating`}
            </Button>
          )}
          {!inChat && (
            <PopoverClose
              render={<Button size="sm" variant="ghost" />}
              onClick={() => {
                if (window.matchMedia(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY).matches)
                  closeBotThreadsPanel(owner);
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: buildThreadRouteParams(ref),
                });
              }}
            >{gt`Open full chat`}</PopoverClose>
          )}
        </div>
      </div>
    </div>
  );
}
