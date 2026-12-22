import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  threadModelCopy as copy,
  parseSprintThreadModels,
  SPRINT_PLAN_FILE,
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
import { choosePoolModel } from "@t3tools/shared/usageLimits";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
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
import { LayersIcon, PlusIcon } from "../icons/lucide-hugeicons";
import { useSprintFile } from "./SprintFileEditor";
import { ThreadModelMenu } from "./ThreadModelMenu";
import { useSprintModelChoices } from "./useSprintModelChoices";
import { useThreadModelSaves } from "./useThreadModelSaves";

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
  const list = useThreadModelSaves({
    stored: parseSprintThreadModels(plan.contents ?? ""),
    rewrite: plan.rewrite,
    onRejected: (reason) =>
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: m(copy.saveError),
          description: reason === "moved" ? m(copy.conflict) : m(copy.failed),
        }),
      ),
  });
  const models = list.models.length ? list.models : [props.sprintModel];
  const modelCatalogRefresh =
    useAtomValue(serverEnvironment.configValueAtom(environmentId))?.environment.capabilities
      .modelCatalogRefresh === true;
  const { instanceEntries, modelOptionsByInstance } = useSprintModelChoices(
    environmentId,
    props.projectId,
    () => models[0] ?? null,
  );
  const now = useNowMinute();
  const reading = plan.canReadFiles && plan.contents === null && !plan.unreadable;
  const providers = instanceEntries.filter((p) => p.enabled).map((p) => p.snapshot);
  const choice = choosePoolModel(models, providers, Date.parse(`${now}:00.000Z`));
  const label = m(copy.models);
  return (
    <>
      <NewProjectThread
        title={props.title}
        sprintRef={props.sprintRef}
        projectId={props.projectId}
        selection={choice.next?.selection ?? models[0] ?? props.sprintModel}
        disabled={reading || list.saving}
      />
      {plan.canReadFiles && plan.contents !== null && (
        <ThreadModelMenu
          environmentId={environmentId}
          trigger={
            <Button
              variant="ghost"
              size="icon-sm"
              data-testid="sprint-thread-model"
              aria-label={label}
              title={label}
            />
          }
          triggerContent={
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
          }
          models={models}
          choice={choice}
          instanceEntries={instanceEntries}
          modelOptionsByInstance={modelOptionsByInstance}
          disabled={!canWrite || plan.truncated}
          onChange={(next) => void list.save(next)}
          onOpenChange={(open) => {
            if (!open) return;
            if (modelCatalogRefresh)
              void refreshProviders({ environmentId, input: { modelCatalogOnly: true } });
            if (choice.entries.some((entry) => entry.usage.status === "refresh"))
              void refreshUsageLimits(
                environmentId,
                () => refreshProviders({ environmentId, input: { limitsOnly: true } }),
                true,
              );
          }}
        />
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
