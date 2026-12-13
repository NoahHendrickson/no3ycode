/**
 * The model a sprint's new threads run on, an icon button beside the Threads tab's search — see
 * `.fork/customizations.yaml#fork-sprints`. It is PLAN.md's `Thread model:` line: a change reads
 * the file fresh, rewrites only that line, and tells the sprint on its next message.
 */
import type { EnvironmentId, ModelSelection, ProjectId, ScopedThreadRef } from "@t3tools/contracts";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { AuthOrchestrationOperateScope, CommandId, type ThreadId } from "@t3tools/contracts";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useState } from "react";

import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { Button } from "~/components/ui/button";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { newThreadId } from "~/lib/utils";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { useProject, useQuietThreadShell } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";

import { closeBotThreadsPanel } from "../bots/botThreadsPanelStore";
import { PlusIcon } from "../icons/lucide-hugeicons";

import { useSprintFile } from "./SprintFileEditor";
import { SprintModelPicker } from "./SprintModelPicker";
import {
  parseSprintThreadModel,
  SPRINT_PLAN_FILE,
  withSprintThreadModel,
} from "@t3tools/client-runtime/fork-sprint-threads";
import { useSprintModelChoices } from "./useSprintModelChoices";

const LABEL = "Model for new threads";

export function SprintThreadModel(props: { readonly sprintRef: ScopedThreadRef }) {
  const shell = useQuietThreadShell(props.sprintRef);
  if (shell === null || shell.worktreePath === null || shell.projectId === null) return null;
  return (
    <SprintThreadModelFromPlan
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
  const plan = useSprintFile(props.sprintRef, props.folder, SPRINT_PLAN_FILE);
  const [pendingModel, setPendingModel] = useState<ModelSelection | null>(null);

  const saveThreadModel = async (selection: ModelSelection) => {
    setPendingModel(selection);
    const written = await plan.rewrite((current) => withSprintThreadModel(current, selection));
    setPendingModel(null);
    if (written) return;
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: "Could not save the thread model",
        description: "PLAN.md was not changed. Try again.",
      }),
    );
  };

  const reading = plan.canReadFiles && plan.contents === null && !plan.unreadable;
  const selection =
    pendingModel ??
    (plan.contents === null ? null : parseSprintThreadModel(plan.contents)) ??
    props.sprintModel;
  return (
    <>
      <NewProjectThread
        title={props.title}
        sprintRef={props.sprintRef}
        projectId={props.projectId}
        selection={selection}
        disabled={reading || pendingModel !== null}
      />
      {plan.canReadFiles && plan.contents !== null && (
        <SprintThreadModelButton
          environmentId={props.sprintRef.environmentId}
          projectId={props.projectId}
          selection={selection}
          disabled={pendingModel !== null}
          onChange={(selection) => void saveThreadModel(selection)}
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

function SprintThreadModelButton(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly selection: ModelSelection;
  readonly disabled: boolean;
  readonly onChange: (selection: ModelSelection) => void;
}) {
  const { instanceEntries, modelOptionsByInstance } = useSprintModelChoices(
    props.environmentId,
    props.projectId,
    () => props.selection,
  );
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex shrink-0" data-testid="sprint-thread-model" />}>
        <SprintModelPicker
          environmentId={props.environmentId}
          instanceEntries={instanceEntries}
          modelOptionsByInstance={modelOptionsByInstance}
          selection={props.selection}
          disabled={props.disabled}
          onChange={props.onChange}
          iconLabel={LABEL}
        />
      </TooltipTrigger>
      <TooltipPopup side="bottom">{LABEL}</TooltipPopup>
    </Tooltip>
  );
}
