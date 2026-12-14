import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  threadModelCopy as copy,
  hasRepeatedThreadModel,
  parseSprintThreadModels,
  SPRINT_PLAN_FILE,
  withSprintThreadModel,
} from "@t3tools/client-runtime/fork-sprint-threads";
import {
  AuthFilesystemWriteScope,
  AuthOrchestrationOperateScope,
  CommandId,
  type ThreadId,
  type ModelSelection,
  type ProjectId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { choosePoolModel, poolWindowLabel } from "@t3tools/shared/usageLimits";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { useNowMinute } from "~/hooks/useNowMinute";
import { newThreadId } from "~/lib/utils";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { useProject, useQuietThreadShell } from "~/state/entities";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";

import { closeBotThreadsPanel } from "../bots/botThreadsPanelStore";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { ArrowUpIcon, LayersIcon, PlusIcon, XIcon } from "../icons/lucide-hugeicons";
import { UsageCircleMeter } from "../UsageMeter";
import { useSprintFile } from "./SprintFileEditor";
import { SprintModelPicker } from "./SprintModelPicker";
import { useSprintModelChoices } from "./useSprintModelChoices";

export function SprintThreadModel(props: { readonly sprintRef: ScopedThreadRef }) {
  const shell = useQuietThreadShell(props.sprintRef);
  if (shell === null || shell.worktreePath === null || shell.projectId === null) return null;
  return (
    <SprintThreadModelFromPlan
      key={shell.id}
      sprintRef={props.sprintRef}
      folder={shell.worktreePath}
      projectId={shell.projectId}
      title={shell.title}
      sprintModel={shell.modelSelection}
    />
  );
}

function SprintThreadModelFromPlan(props: {
  readonly sprintRef: ScopedThreadRef;
  readonly folder: string;
  readonly projectId: ProjectId;
  readonly title: string;
  readonly sprintModel: ModelSelection;
}) {
  const m = useMessages();
  const { environmentId } = props.sprintRef;
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const canWrite = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const plan = useSprintFile(props.sprintRef, props.folder, SPRINT_PLAN_FILE);
  const [saving, setSaving] = useState(false);
  const stored = parseSprintThreadModels(plan.contents ?? "");
  const models = stored.length ? stored : [props.sprintModel];
  const { instanceEntries, modelOptionsByInstance } = useSprintModelChoices(
    environmentId,
    props.projectId,
    () => models[0] ?? null,
  );
  const now = useNowMinute();
  const reading = plan.canReadFiles && plan.contents === null && !plan.unreadable;
  const disabled = saving || !canWrite || plan.truncated;
  const save = async (next: readonly ModelSelection[]) => {
    if (disabled) return;
    if (hasRepeatedThreadModel(next)) {
      toastManager.add(stackedThreadToast({ type: "error", title: m(copy.duplicate) }));
      return;
    }
    setSaving(true);
    let moved = false;
    const written = await plan.rewrite((current) => {
      moved = JSON.stringify(parseSprintThreadModels(current)) !== JSON.stringify(stored);
      return moved ? current : withSprintThreadModel(current, next);
    });
    setSaving(false);
    if (!written || moved)
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: m(copy.saveError),
          description: moved ? m(copy.conflict) : m(copy.failed),
        }),
      );
  };
  const providers = instanceEntries.filter((p) => p.enabled).map((p) => p.snapshot);
  const { entries, next } = choosePoolModel(models, providers, Date.parse(`${now}:00.000Z`));
  const picker = { environmentId, instanceEntries, modelOptionsByInstance, disabled };
  const label = m(copy.models);
  return (
    <>
      <NewProjectThread
        title={props.title}
        sprintRef={props.sprintRef}
        projectId={props.projectId}
        selection={next?.selection ?? models[0] ?? props.sprintModel}
        disabled={reading || saving}
      />
      {plan.canReadFiles && plan.contents !== null && (
        <Popover
          onOpenChange={(open) => {
            if (open && entries.some((entry) => entry.usage.status === "refresh")) {
              void refreshUsageLimits(
                environmentId,
                () => refreshProviders({ environmentId, input: { limitsOnly: true } }),
                true,
              );
            }
          }}
        >
          <PopoverTrigger
            data-testid="sprint-thread-model"
            aria-label={label}
            title={label}
            render={<Button variant="ghost" size="icon-sm" />}
          >
            <span className="flex -space-x-1">
              {models.map((m) => {
                const instance = instanceEntries.find((p) => p.instanceId === m.instanceId);
                return instance ? (
                  <ForkThreadProviderMark
                    key={JSON.stringify([m.instanceId, m.model])}
                    size={models.length === 1 ? "md" : "xs"}
                    provider={{
                      environmentId,
                      instanceId: m.instanceId,
                      driver: instance.driverKind,
                    }}
                  />
                ) : (
                  <LayersIcon key={JSON.stringify([m.instanceId, m.model])} className="size-4" />
                );
              })}
            </span>
          </PopoverTrigger>
          <PopoverPopup align="end" width="lg" padding="none" aria-label={label}>
            <div className="border-b px-4 py-3">
              <h3 className="text-sm font-medium">{label}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{m(copy.rule)}</p>
            </div>
            <div className="grid gap-3 px-3 py-3">
              {entries.map(({ selection, usage }, index) => {
                const instance = instanceEntries.find((p) => p.instanceId === selection.instanceId);
                return (
                  <div
                    key={JSON.stringify([selection.instanceId, selection.model])}
                    className="grid gap-1"
                  >
                    <div className="flex items-center gap-1">
                      <div className="flex min-w-0 flex-1 overflow-hidden">
                        <SprintModelPicker
                          {...picker}
                          selection={selection}
                          onChange={(model) => void save(models.with(index, model))}
                        />
                      </div>
                      {models.length > 1 && next?.selection === selection && (
                        <span className="text-xs font-medium text-success">{m(copy.next)}</span>
                      )}
                      {index > 0 && (
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          disabled={disabled}
                          aria-label={m(copy.move)}
                          onClick={() =>
                            void save(
                              models.with(index, models[index - 1]!).with(index - 1, selection),
                            )
                          }
                        >
                          <ArrowUpIcon />
                        </Button>
                      )}
                      {models.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          disabled={disabled}
                          aria-label={m(copy.remove)}
                          onClick={() => void save(models.filter((_, i) => i !== index))}
                        >
                          <XIcon />
                        </Button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-2 text-xs text-muted-foreground">
                      <span>{instance?.displayName ?? selection.instanceId}</span>
                      {usage.status === "known"
                        ? usage.windows.map((w) => (
                            <span key={w.id} className="flex items-center gap-1">
                              <UsageCircleMeter
                                showUsed={false}
                                remaining={Math.floor(100 - w.usedPercent)}
                              />
                              {poolWindowLabel(w)}
                            </span>
                          ))
                        : usage.status === "unavailable"
                          ? m(copy.unavailable)
                          : m(copy.unknown)}
                      {models.some(
                        (m, i) => i < index && m.instanceId === selection.instanceId,
                      ) && <span>{m(copy.shared)}</span>}
                    </div>
                  </div>
                );
              })}
              {models.length < 3 && (
                <div className="flex">
                  <SprintModelPicker
                    key={models.length}
                    {...picker}
                    selection={null}
                    onChange={(model) => void save([...models, model])}
                  />
                </div>
              )}
            </div>
            {models.length > 1 && !next && (
              <p className="border-t px-4 py-3 text-xs text-muted-foreground">{m(copy.ask)}</p>
            )}
          </PopoverPopup>
        </Popover>
      )}
    </>
  );
}

function NewProjectThread(props: {
  readonly title: string;
  readonly sprintRef: ScopedThreadRef;
  readonly projectId: ProjectId;
  readonly selection: ModelSelection;
  readonly disabled: boolean;
}) {
  const gt = useGT();
  const { environmentId } = props.sprintRef;
  const project = useProject(scopeProjectRef(environmentId, props.projectId));
  const settings = useEnvironmentSettings(environmentId);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const navigate = useNavigate();
  const create = useOrchestrationCommand(threadEnvironment.create);
  const attach = useOrchestrationCommand(threadEnvironment.setProjectMembership, {
    reportFailure: false,
  });
  const [busy, setBusy] = useState(false);
  if (!project || !canOperate) return null;
  const label = gt`New thread in ${{ name: props.title }}`;
  const join = async (threadId: ThreadId) => {
    const joined = await attach({
      environmentId,
      input: {
        threadId,
        owner: props.sprintRef,
        attached: true,
        commandId: CommandId.make(`join:${threadId}`),
      },
    });
    if (joined._tag !== "Success") {
      const toast = toastManager.add(
        stackedThreadToast({
          type: "warning",
          title: gt`Could not confirm that the thread joined ${{ name: props.title }}`,
          timeout: 0,
          actionProps: {
            children: gt`Retry`,
            onClick: () => {
              toastManager.close(toast);
              setBusy(true);
              void join(threadId).finally(() => setBusy(false));
            },
          },
        }),
      );
      return;
    }
    if (window.matchMedia(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY).matches)
      closeBotThreadsPanel(props.sprintRef);
    await navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams({ environmentId, threadId }),
    });
  };
  const start = async () => {
    const threadId = newThreadId();
    const created = await create({
      environmentId,
      input: {
        threadId,
        projectId: project.id,
        // oxlint-disable-next-line t3code/no-untranslated-copy -- The server recognizes this exact placeholder for first-message titles.
        title: "New thread",
        modelSelection: props.selection,
        runtimeMode: resolveProjectSettings(settings, project.id, project).settings
          .defaultRuntimeMode,
        interactionMode: "default",
        branch: null,
        worktreePath: null,
      },
    });
    if (created._tag === "Success") await join(threadId);
  };
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            disabled={busy || props.disabled}
            onClick={() => {
              setBusy(true);
              void start().finally(() => setBusy(false));
            }}
          />
        }
      >
        <PlusIcon />
      </TooltipTrigger>
      <TooltipPopup side="bottom">{label}</TooltipPopup>
    </Tooltip>
  );
}
