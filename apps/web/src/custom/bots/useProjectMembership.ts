/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import * as Effect from "effect/Effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { peerLinkEnvironment } from "~/state/peerLinks";
import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  forkWorkOwnerRef,
  isForkBotThread,
  isForkCoordinatorThread,
  isForkProjectLead,
} from "@t3tools/shared/forkBotTags";
import { availableScratchWorkspaceRoot } from "@t3tools/client-runtime/operations/projects";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { readProject, readThreadShell, readThreadShells } from "~/state/entities";
import { readEnvironment } from "~/state/environments";
import { readEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

/* fork:begin fork-thread-to-sprint — see .fork/customizations.yaml#fork-thread-to-sprint */
import { msg, useMessages } from "gt-react";
import { canForkStartSprint } from "@t3tools/shared/forkBotTags";
import { projectEnvironment } from "~/state/projects";
import { sprintConversion, canDraftSprint } from "../sprints/sprintConversion";
/* fork:end fork-thread-to-sprint */
type MembershipAction =
  | "turn-into-sprint"
  | "add-to-project"
  | "remove-from-project"
  | `project:${string}`;

function targets(thread: EnvironmentThreadShell) {
  return readThreadShells().flatMap((lead) => {
    if (lead.archivedAt !== null || !isForkProjectLead(lead.source)) return [];
    const remote = lead.environmentId !== thread.environmentId;
    const owner = { environmentId: lead.environmentId, threadId: lead.id };
    return [{ lead, remote, owner }];
  });
}

export function useProjectMembership() {
  /* fork:begin fork-thread-to-sprint — see .fork/customizations.yaml#fork-thread-to-sprint */
  const m = useMessages();
  /* fork:end fork-thread-to-sprint */
  const setMembership = useOrchestrationCommand(threadEnvironment.setProjectMembership);
  function items(
    thread: EnvironmentThreadShell,
    canOperate: boolean,
  ): ContextMenuItem<MembershipAction>[] {
    if (
      !isListedThreadLineage(thread.lineage) ||
      isForkBotThread(thread.source.tags) ||
      thread.source.delegatedFrom != null
    )
      return [];
    if (forkWorkOwnerRef(thread.source, thread.environmentId) !== null) {
      return [
        {
          id: "remove-from-project",
          label: "Remove from project",
          icon: "ungroup",
          disabled: !canOperate,
        },
      ];
    }
    if (isForkCoordinatorThread(thread.source)) return [];
    const children = targets(thread).map(({ lead, remote, owner }) => ({
      id: `project:${JSON.stringify(owner)}` as const,
      label: lead.title,
      ...(remote
        ? { detail: readEnvironment(lead.environmentId)?.label ?? lead.environmentId }
        : {}),
      disabled:
        !canOperate ||
        !readEnvironmentScope(lead.environmentId, AuthOrchestrationOperateScope) ||
        (remote &&
          (readEnvironment(thread.environmentId)?.serverConfig?.environment.capabilities
            .forkLinkedWork !== true ||
            readEnvironment(lead.environmentId)?.serverConfig?.environment.capabilities
              .forkLinkedWork !== true)),
    }));
    const environment = readEnvironment(thread.environmentId);
    const scratch = availableScratchWorkspaceRoot(
      environment?.connection.phase,
      environment?.serverConfig,
    );
    const project = readProject(scopeProjectRef(thread.environmentId, thread.projectId));
    const conversion: ContextMenuItem<MembershipAction>[] =
      project &&
      project.archivedAt == null &&
      scratch !== null &&
      project.workspaceRoot !== scratch &&
      canForkStartSprint(thread.source) &&
      environment?.serverConfig?.environment.capabilities.forkThreadToSprint === true
        ? [
            {
              id: "turn-into-sprint",
              label: m(msg("Turn into a project")),
              icon: "list-tree",
              disabled:
                !canOperate ||
                !canDraftSprint(thread.source) ||
                !appAtomRegistry.get(
                  projectEnvironment.createSprint.permissionAtom(thread.environmentId),
                ),
            },
          ]
        : [];
    return children.length === 0
      ? conversion
      : [
          ...conversion,
          {
            id: "add-to-project",
            label: "Add to project",
            icon: "list-tree",
            disabled: !canOperate,
            children,
          },
        ];
  }
  async function change(id: string, thread: EnvironmentThreadShell) {
    const owner = forkWorkOwnerRef(thread.source, thread.environmentId);
    if (id === "remove-from-project" && owner !== null) {
      await setMembership({
        environmentId: thread.environmentId,
        input: { threadId: thread.id, owner, attached: false },
      });
      return;
    }
    const target = targets(thread).find((entry) => `project:${JSON.stringify(entry.owner)}` === id);
    if (!target || owner !== null) return;
    const { lead, remote } = target;
    const attached = await setMembership({
      environmentId: thread.environmentId,
      input: { threadId: thread.id, owner: target.owner, attached: true },
    });
    if (!remote || attached._tag !== "Success") return;
    peerLinkEnvironment.refreshNamesLacking(appAtomRegistry, lead.environmentId, [
      thread.environmentId,
    ]);
    const linked = await Effect.runPromise(
      AtomRegistry.getResult(
        appAtomRegistry,
        peerLinkEnvironment.names({ environmentId: lead.environmentId, input: {} }),
        { suspendOnWaiting: true },
      ).pipe(
        Effect.map(({ links }) =>
          links.some((link) => link.environmentId === thread.environmentId),
        ),
        Effect.orElseSucceed(() => undefined),
      ),
    );
    if (linked === false) {
      toastManager.add(
        stackedThreadToast({
          type: "warning",
          title: `Added to ${lead.title}`,
          description: `To receive work reports, link ${readEnvironment(lead.environmentId)?.label ?? lead.environmentId} to ${readEnvironment(thread.environmentId)?.label ?? thread.environmentId} in Settings.`,
        }),
      );
    }
  }
  function pick(id: string, thread: EnvironmentThreadShell): id is MembershipAction {
    if (id === "turn-into-sprint") {
      const ref = { threadId: thread.id, environmentId: thread.environmentId };
      const current = readThreadShell(ref);
      if (current && readProject(scopeProjectRef(current.environmentId, current.projectId)))
        appAtomRegistry.set(sprintConversion, ref);
      return true;
    }
    if (!id.startsWith("project:") && id !== "remove-from-project" && id !== "add-to-project")
      return false;
    void change(id, thread);
    return true;
  }
  return { items, pick };
}
