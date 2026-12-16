import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import {
  delegatedChildIsWorking,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import { subagentRequest } from "@t3tools/client-runtime/state/threads";
import {
  deriveThreadSubagentsOverview,
  type ThreadSubagentOverviewRow,
} from "@t3tools/client-runtime/state/thread-subagents";
import type { OrchestrationV2RemoteTaskChild, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import type { ReactNode } from "react";

import { EnvironmentSubagentAvatar } from "~/components/chat/V2LifecycleRow";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { ThreadMachine, useThreadMachine } from "~/custom/ThreadMachine";
import { useRightPanelStore } from "~/rightPanelStore";
import {
  useDescendantSubagentShells,
  useHiddenThreadKeys,
  useQuietThreadProjection,
  useReopenedRemoteTasks,
} from "~/state/entities";
import { readEnvironment } from "~/state/environments";
import { forkSubagentRowFromAgent } from "../forkSubagentTree";
import { ForkProviderMarkOr } from "../icons/ModelPickerProviderGlyph";
import { threadRowOpenSurfaceClassName } from "../sidebarV2RowPolicy";
import { SidebarV2StatusBadge } from "../SidebarV2StatusIndicator";
import "./CoordinatorSidebar.css";

export function CoordinatorSidebar(props: {
  readonly thread: EnvironmentThreadShell;
  readonly selected: boolean;
  readonly remoteChildren: ReadonlyArray<EnvironmentThreadShell>;
  readonly onOpen: (ref: ScopedThreadRef) => Promise<void>;
  readonly children: ReactNode;
}) {
  const { thread, onOpen } = props;
  const ref = scopeThreadRef(thread.environmentId, thread.id);
  const shells = useDescendantSubagentShells(ref);
  const hidden = useHiddenThreadKeys();
  // Only the open conversation already streams its detail. Other rows use the sidebar shells.
  const detail = props.selected ? ref : null;
  const projection = useQuietThreadProjection(detail)?.projection;
  const reopened = useReopenedRemoteTasks(detail);
  const remoteShells = props.remoteChildren.filter(
    (child) =>
      child.delegatedFrom?.environmentId === ref.environmentId &&
      child.delegatedFrom.threadId === ref.threadId &&
      ((child.connectionPhase === "connected" && delegatedChildIsWorking(child.source)) ||
        subagentRequest(child.source) !== null),
  );
  const rows = deriveThreadSubagentsOverview({
    currentThreadId: thread.id,
    projection,
    shells,
    reopenedRemoteTaskIds: reopened,
    isThreadHidden: (threadId) =>
      hidden.has(threadKey({ environmentId: thread.environmentId, threadId })),
  }).rows;
  const agents: SidebarAgent[] = [];
  for (const row of rows) {
    const remote = row.subagent?.remoteChild;
    const shell = remote
      ? remoteShells.find(
          (child) => child.environmentId === remote.environmentId && child.id === remote.threadId,
        )?.source
      : row.childShell;
    if (row.active || (shell && (remote || subagentRequest(shell)))) {
      agents.push({ ...row, childShell: shell ?? null, remote });
    }
  }
  for (const child of remoteShells) {
    if (
      agents.some(
        ({ remote }) =>
          remote?.environmentId === child.environmentId && remote.threadId === child.id,
      )
    )
      continue;
    agents.push({
      key: threadKey({ environmentId: child.environmentId, threadId: child.id }),
      childShell: child.source,
      childThreadId: null,
      subagent: null,
      remote: {
        environmentId: child.environmentId,
        threadId: child.id,
        label: readEnvironment(child.environmentId)?.label ?? child.environmentId,
      },
    });
  }
  if (
    !projection &&
    agents.length === 0 &&
    ((thread.runningSubagentCount ?? 0) > 0 ||
      thread.pendingBackgroundTasks.some((task) => task.kind === "subagent"))
  ) {
    agents.push({
      key: "background",
      childShell: null,
      childThreadId: null,
      subagent: null,
      remote: undefined,
    });
  }
  const grouped = props.selected && agents.length > 0;
  return (
    <li
      className="min-w-0 list-none"
      data-fork-coordinator-group=""
      data-active={grouped || undefined}
    >
      <ul
        role="presentation"
        data-fork-coordinator-tree=""
        className={cn(
          "flex min-w-0 flex-col",
          agents.length > 0 && "pb-1.5",
          grouped && threadRowOpenSurfaceClassName("card"),
        )}
      >
        {props.children}
        {agents.map((row) => (
          <ActiveAgent key={row.key} row={row} parent={ref} onOpen={onOpen} />
        ))}
      </ul>
    </li>
  );
}

type SidebarAgent = Pick<
  ThreadSubagentOverviewRow,
  "key" | "childShell" | "childThreadId" | "subagent"
> & {
  readonly remote: OrchestrationV2RemoteTaskChild | undefined;
};

function ActiveAgent({
  row,
  parent,
  onOpen,
}: {
  readonly row: SidebarAgent;
  readonly parent: ScopedThreadRef;
  readonly onOpen: (ref: ScopedThreadRef) => Promise<void>;
}) {
  const gt = useGT();
  const { subagent, childShell, childThreadId } = row;
  const member = subagent && forkSubagentRowFromAgent(subagent);
  const title = member?.titled
    ? member.title
    : formatSubagentDisplayTitle(childShell?.title ?? member?.title ?? gt`Subagent`);
  const request = childShell ? subagentRequest(childShell) : null;
  const status =
    request === "approval" ? gt`Needs approval` : request ? gt`Needs input` : gt`Working`;
  const provider = subagent?.providerInstanceId ?? childShell?.providerInstanceId;
  const remote = row.remote;
  const machine = useThreadMachine(remote?.environmentId ?? parent.environmentId, remote?.label);
  const open = () => {
    const panel = useRightPanelStore.getState();
    if (remote)
      panel.openLinkedThread(parent, { ...remote, viaEnvironmentId: parent.environmentId, title });
    else if (childThreadId) panel.openThread(parent, childThreadId);
    else panel.open(parent, "subagents");
    void onOpen(parent);
  };
  return (
    <li className="min-w-0 list-none px-1" data-fork-active-subagent={row.key}>
      <Button
        variant="ghost"
        size="xs"
        className="w-full justify-start pointer-coarse:after:hidden"
        onClick={open}
        title={machine ? `${title} · ${machine.label}` : title}
        aria-description={machine?.label}
        aria-label={`${title} · ${status}`}
      >
        <SidebarV2StatusBadge
          status={{
            mark: request
              ? { label: status, mark: "dot", tone: "input" }
              : { label: status, mark: "working" },
            seed: row.key,
          }}
        >
          <ForkProviderMarkOr
            driver={remote ? null : (subagent?.driver ?? null)}
            size="1rem"
            fallback={
              provider ? (
                <EnvironmentSubagentAvatar
                  environmentId={parent.environmentId}
                  providerInstanceId={provider}
                  remote={remote}
                  className="size-4 rounded-none border-0 bg-transparent ring-0"
                  iconClassName="size-4"
                />
              ) : null
            }
          />
        </SidebarV2StatusBadge>
        <span className="ms-1 truncate text-sidebar-label font-normal opacity-75">{title}</span>
        <ThreadMachine machine={machine} mode="icon" />
      </Button>
    </li>
  );
}
