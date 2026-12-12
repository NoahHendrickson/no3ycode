/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { peerLinkEnvironment } from "~/state/peerLinks";
import {
  type ContextMenuItem,
  AuthOrchestrationOperateScope,
  isListedThreadLineage,
} from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  FORK_BOT_PEER_PREFIX,
  forkBotWorkOwner,
  forkBotWorkTag,
  forkRemoteOwner,
  isForkBotThread,
  isForkCoordinatorThread,
  isForkProjectLead,
} from "@t3tools/shared/forkBotTags";
import { readThreadShells } from "~/state/entities";
import { readEnvironment } from "~/state/environments";
import { readEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

type MembershipAction = "add-to-sprint" | "remove-from-sprint" | `sprint:${string}`;

function targets(thread: EnvironmentThreadShell) {
  return readThreadShells().flatMap((lead) => {
    if (lead.archivedAt !== null || !isForkProjectLead(lead.source)) return [];
    const remote = lead.environmentId !== thread.environmentId;
    const owner = remote ? forkRemoteOwner(lead.environmentId, lead.id) : lead.id;
    return [{ lead, remote, owner }];
  });
}

export function useProjectMembership() {
  const setTag = useOrchestrationCommand(threadEnvironment.setTag);
  function items(
    thread: EnvironmentThreadShell,
    canOperate: boolean,
  ): ContextMenuItem<MembershipAction>[] {
    if (
      !isListedThreadLineage(thread.lineage) ||
      isForkBotThread(thread.source.tags) ||
      isForkCoordinatorThread(thread.source) ||
      thread.source.delegatedFrom != null
    )
      return [];
    if (forkBotWorkOwner(thread.source.tags) !== null) {
      return [
        {
          id: "remove-from-sprint",
          label: "Remove from project",
          icon: "ungroup",
          disabled: !canOperate,
        },
      ];
    }
    const children = targets(thread).map(({ lead, remote, owner }) => ({
      id: `sprint:${owner}` as const,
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
    return children.length === 0
      ? []
      : [
          {
            id: "add-to-sprint",
            label: "Add to project",
            icon: "list-tree",
            disabled: !canOperate,
            children,
          },
        ];
  }
  async function change(id: string, thread: EnvironmentThreadShell) {
    const owner = forkBotWorkOwner(thread.source.tags);
    if (id === "remove-from-sprint" && owner !== null) {
      await setTag({
        environmentId: thread.environmentId,
        input: { threadId: thread.id, tag: forkBotWorkTag(owner), tagged: false },
      });
      return;
    }
    const target = targets(thread).find((entry) => `sprint:${entry.owner}` === id);
    if (!target || owner !== null) return;
    const { lead, remote } = target;
    const tag = FORK_BOT_PEER_PREFIX + thread.environmentId;
    if (remote && !lead.source.tags?.includes(tag)) {
      const result = await setTag({
        environmentId: lead.environmentId,
        input: { threadId: lead.id, tag, tagged: true },
      });
      if (result._tag !== "Success") return;
    }
    const attached = await setTag({
      environmentId: thread.environmentId,
      input: { threadId: thread.id, tag: forkBotWorkTag(target.owner), tagged: true },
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
    if (!id.startsWith("sprint:") && id !== "remove-from-sprint" && id !== "add-to-sprint")
      return false;
    void change(id, thread);
    return true;
  }
  return { items, pick };
}
