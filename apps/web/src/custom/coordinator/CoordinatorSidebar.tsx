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
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import type { ReactNode } from "react";

import { EnvironmentSubagentAvatar } from "~/components/chat/V2LifecycleRow";
import { Button } from "~/components/ui/button";
import { useRightPanelStore } from "~/rightPanelStore";
import {
  useChildThreadInputs,
  useDescendantSubagentShells,
  useHiddenThreadKeys,
  useQuietThreadProjection,
  useReopenedRemoteTasks,
} from "~/state/entities";
import { forkSubagentRowFromAgent } from "../forkSubagentTree";
import { ForkProviderMarkOr } from "../icons/ModelPickerProviderGlyph";
import { SidebarV2StatusBadge } from "../SidebarV2StatusIndicator";
import "./CoordinatorSidebar.css";

export function CoordinatorSidebar(props: {
  readonly thread: EnvironmentThreadShell;
  readonly remoteChildren: ReadonlyArray<EnvironmentThreadShell>;
  readonly onOpen: (ref: ScopedThreadRef) => Promise<void>;
  readonly children: ReactNode;
}) {
  const { thread, onOpen } = props;
  const ref = scopeThreadRef(thread.environmentId, thread.id);
  const shells = useDescendantSubagentShells(ref);
  const hidden = useHiddenThreadKeys();
  const inputs = useChildThreadInputs(ref);
  // The parent's remoteWorking flag is suppressed during its own turn.
  const live =
    (thread.runningSubagentCount ?? 0) > 0 ||
    thread.pendingBackgroundTasks.some((task) => task.kind === "subagent") ||
    inputs.some((child) => child.environmentId !== ref.environmentId) ||
    props.remoteChildren.some(
      (child) =>
        child.delegatedFrom?.environmentId === ref.environmentId &&
        child.delegatedFrom.threadId === ref.threadId &&
        delegatedChildIsWorking(child.source),
    );
  const projection = useQuietThreadProjection(live ? ref : null)?.projection;
  const reopened = useReopenedRemoteTasks(live ? ref : null);
  const rows = deriveThreadSubagentsOverview({
    currentThreadId: thread.id,
    projection,
    shells,
    reopenedRemoteTaskIds: reopened,
    isThreadHidden: (threadId) =>
      hidden.has(threadKey({ environmentId: thread.environmentId, threadId })),
  }).rows;
  return (
    <li className="min-w-0 list-none">
      <ul role="presentation" data-fork-coordinator-tree="" className="flex min-w-0 flex-col">
        {props.children}
        {rows.map((row) => {
          const remote = row.subagent?.remoteChild;
          const shell = remote
            ? inputs.find(
                (child) =>
                  child.environmentId === remote.environmentId && child.id === remote.threadId,
              )?.source
            : row.childShell;
          const request = shell ? subagentRequest(shell) : null;
          return row.active || request ? (
            <ActiveAgent key={row.key} row={row} parent={ref} request={request} onOpen={onOpen} />
          ) : null;
        })}
      </ul>
    </li>
  );
}

function ActiveAgent({
  row,
  request,
  parent,
  onOpen,
}: {
  readonly row: ThreadSubagentOverviewRow;
  readonly request: ReturnType<typeof subagentRequest>;
  readonly parent: ScopedThreadRef;
  readonly onOpen: (ref: ScopedThreadRef) => Promise<void>;
}) {
  const gt = useGT();
  const { subagent, childShell, childThreadId } = row;
  const member = subagent && forkSubagentRowFromAgent(subagent);
  const title = member?.titled
    ? member.title
    : formatSubagentDisplayTitle(childShell?.title ?? member?.title ?? gt`Subagent`);
  const status =
    request === "approval" ? gt`Needs approval` : request ? gt`Needs input` : gt`Working`;
  const provider = subagent?.providerInstanceId ?? childShell?.providerInstanceId;
  const remote = subagent?.remoteChild;
  const open = () => {
    const panel = useRightPanelStore.getState();
    if (remote)
      panel.openLinkedThread(parent, { ...remote, viaEnvironmentId: parent.environmentId, title });
    else if (childThreadId) panel.openThread(parent, childThreadId);
    else panel.open(parent, "subagents");
    void onOpen(parent);
  };
  return (
    <li className="relative min-w-0 list-none ps-8" data-fork-active-subagent={row.key}>
      <Button
        variant="ghost"
        size="sm"
        className="w-full justify-start"
        onClick={open}
        title={title}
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
        <span className="truncate text-sidebar-label">{title}</span>
      </Button>
    </li>
  );
}
