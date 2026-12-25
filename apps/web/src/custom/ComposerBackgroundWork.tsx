import type { CSSProperties } from "react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ArrowUpRightIcon } from "./icons/lucide-hugeicons";

import { BotIcon, ComputerActivityIcon, ComputerTerminalIcon } from "./icons/lucide-hugeicons";

import { AgentElapsed } from "~/components/chat/AgentElapsed";
import { ComposerControl } from "~/components/chat/ComposerControl";
import { Popover, PopoverClose, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";

import {
  composerSubagentProviders,
  composerSubagentStopTargets,
  glanceCommandLabel,
  splitComposerBackgroundWork,
  type ComposerBackgroundWorkItem,
  type ComposerSubagentProvider,
} from "./composerBackgroundWork.logic";
import { SubagentCellsMark } from "./SubagentCellsMark";
import { EnvironmentSubagentAvatar } from "~/components/chat/V2LifecycleRow";
import { cn } from "~/lib/utils";
import {
  forkSubagentMarkDriver,
  forkSubagentStatusMark,
  useForkSubagentEffort,
} from "./ForkSubagentGroup";
import { formatForkSubagentModel, type ForkSubagentTreeRow } from "./forkSubagentTree";
import { ForkProviderMarkOr, hasForkProviderMark } from "./icons/ModelPickerProviderGlyph";
import { SidebarV2StatusMark } from "./SidebarV2StatusIndicator";
import { StopSquareIcon } from "./StopSquareIcon";
import { useStopComposerSubagents } from "./useStopComposerSubagents";

export interface ComposerBackgroundWorkViewProps {
  readonly kind: "subagents" | "monitoring";
  /** This kind's tasks alone. A subagent's task row draws its identity: mark, status, title, model (composerBackgroundWorkItems). */
  readonly items: ReadonlyArray<ComposerBackgroundWorkItem>;
  readonly stopping: boolean;
  /** False when Stop has nothing to act on (mid-turn, or no operate scope): the square is not drawn. */
  readonly canStop: boolean;
  /** This chip's square stops the other kind too, and says so. */
  readonly stopsEverything?: boolean;
  readonly onStop: () => void;
  readonly onOpenThread: (threadId: ThreadId) => void;
  readonly environmentId: EnvironmentId;
}

/** Background work above the composer (fork-composer-shell): subagents and monitoring each get a
 * chip. The server stops a whole thread or one subagent, never the monitors alone, so beside
 * subagents the monitoring chip has no square; once it is alone, the thread's Stop is its Stop.
 * A subagent with no stop of its own (most native ones) makes the subagents' square stop it all. */
export function ComposerBackgroundWorkChips(
  props: Omit<ComposerBackgroundWorkViewProps, "kind"> & { readonly threadId: ThreadId },
) {
  const { subagents, monitoring } = splitComposerBackgroundWork(props.items);
  const mixed = subagents.length > 0 && monitoring.length > 0;
  const stopTargets = mixed ? composerSubagentStopTargets(subagents) : null;
  const subagentStop = useStopComposerSubagents(props.environmentId, props.threadId, subagents);
  return (
    <>
      {subagents.length > 0 ? (
        <ComposerBackgroundWorkChip
          kind="subagents"
          items={subagents}
          stopping={props.stopping || subagentStop.stopping}
          canStop={props.canStop}
          stopsEverything={mixed && stopTargets === null}
          onStop={stopTargets === null ? props.onStop : () => void subagentStop.stop(stopTargets)}
          onOpenThread={props.onOpenThread}
          environmentId={props.environmentId}
        />
      ) : null}
      {monitoring.length > 0 ? (
        <ComposerBackgroundWorkChip
          kind="monitoring"
          items={monitoring}
          stopping={props.stopping}
          canStop={props.canStop && !mixed}
          onStop={props.onStop}
          onOpenThread={props.onOpenThread}
          environmentId={props.environmentId}
        />
      ) : null}
    </>
  );
}

function subagentBrandStyle(brand: string | null) {
  return brand === null ? undefined : ({ "--fork-subagent-brand": brand } as CSSProperties);
}

/** Subagents on several providers: each provider's mark and count in a pill of its colour. */
function SubagentProviderPills(props: {
  readonly providers: ReadonlyArray<ComposerSubagentProvider>;
  readonly environmentId: EnvironmentId;
}) {
  return (
    <span aria-hidden data-fork-subagent-pills>
      {props.providers.map(({ key, brand, count, member }) => (
        <span
          key={key}
          data-fork-subagent-pill
          data-subagent-tint={brand === null ? undefined : ""}
          style={subagentBrandStyle(brand)}
        >
          {member === undefined ? (
            <BotIcon className="size-3" />
          ) : (
            <ForkProviderMarkOr
              driver={forkSubagentMarkDriver(member)}
              size="0.75rem"
              fallback={
                <EnvironmentSubagentAvatar
                  environmentId={props.environmentId}
                  providerInstanceId={member.providerInstanceId}
                  driver={member.driver}
                  remote={member.remote}
                  className="size-3 rounded-none border-0 bg-transparent ring-0"
                  iconClassName="size-3"
                />
              }
            />
          )}
          {count}
        </span>
      ))}
    </span>
  );
}

/** One kind of background work: the label/** One kind of background work: the label opens the task list, a subagent's row opens its thread,
 * and the square stops it. @public — Storybook draws it. */
export function ComposerBackgroundWorkChip(props: ComposerBackgroundWorkViewProps) {
  const subagents = props.kind === "subagents";
  const count = props.items.length;
  const providers = subagents ? composerSubagentProviders(props.items) : [];
  // One provider colours the whole chip; several each get a pill in a neutral one.
  const brand = providers.length === 1 ? (providers[0]?.brand ?? null) : null;
  const name = subagents ? `${count} ${count === 1 ? "subagent" : "subagents"}` : "Monitoring";
  const label = props.stopping ? "Stopping..." : name;
  const stopName =
    props.stopsEverything === true ? "all background work" : subagents ? "subagents" : "monitoring";
  const stopLabel = props.stopping ? `Stopping ${stopName}` : `Stop ${stopName}`;
  return (
    <span
      data-fork-composer-status-chip="background-work"
      data-subagent-tint={brand === null ? undefined : ""}
      style={subagentBrandStyle(brand)}
    >
      {/* A button's children are presentational, so "Stopping..." is announced from here. */}
      <span role="status" className="sr-only">
        {label}
      </span>
      <Popover>
        <PopoverTrigger
          openOnHover
          render={
            <ComposerControl
              size="xs"
              data-fork-status-chip-main
              data-fork-status-chip-solo={props.canStop ? undefined : ""}
              aria-label={`${label}: show ${subagents ? "subagents" : "background work"}`}
            />
          }
        >
          <span
            data-fork-liveness-mark
            aria-hidden
            className="flex size-3.5 shrink-0 items-center justify-center"
          >
            {subagents ? <SubagentCellsMark /> : <ComputerActivityIcon className="size-3.5" />}
          </span>
          <span aria-hidden className="min-w-0 truncate">
            {label}
          </span>
          {providers.length > 1 ? (
            <SubagentProviderPills providers={providers} environmentId={props.environmentId} />
          ) : null}
        </PopoverTrigger>
        <PopoverPopup
          side="top"
          align="start"
          sideOffset={6}
          width={subagents ? "md" : "sm"}
          padding="compact"
          data-fork-background-work-popup
        >
          <ul data-fork-monitoring-tasks className="flex max-h-60 flex-col overflow-y-auto">
            {props.items.map((task) => (
              <BackgroundWorkTaskRow
                key={task.taskId}
                task={task}
                environmentId={props.environmentId}
                onOpenThread={props.onOpenThread}
              />
            ))}
          </ul>
        </PopoverPopup>
      </Popover>
      {props.canStop ? (
        <ComposerControl
          size="xs"
          data-fork-status-chip-stop
          aria-label={stopLabel}
          title={stopLabel}
          disabled={props.stopping}
          onClick={props.onStop}
        >
          <StopSquareIcon size={10} />
        </ComposerControl>
      ) : null}
    </span>
  );
}

function BackgroundWorkTaskRow(props: {
  readonly task: ComposerBackgroundWorkItem;
  readonly environmentId: EnvironmentId;
  readonly onOpenThread: (threadId: ThreadId) => void;
}) {
  const { task } = props;
  const childThreadId = task.childThreadId;
  if (childThreadId === undefined && task.subagent !== undefined) {
    // A subagent without a local child thread (a linked environment's) has nothing to open.
    return (
      <li className="flex">
        <span data-fork-monitoring-task>
          <SubagentTaskIdentity member={task.subagent} environmentId={props.environmentId} />
        </span>
      </li>
    );
  }
  if (childThreadId === undefined) {
    const label = task.kind === "command" ? glanceCommandLabel(task.label) : task.label;
    return (
      <li className="flex">
        <span data-fork-monitoring-task aria-description={task.kind}>
          <span
            aria-hidden
            data-fork-task-tile
            className="flex size-8 shrink-0 items-center justify-center"
          >
            {task.kind === "command" ? (
              <ComputerTerminalIcon className="size-4" />
            ) : (
              <ComputerActivityIcon className="size-4" />
            )}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm leading-5">{label}</span>
        </span>
      </li>
    );
  }
  return (
    <li className="flex">
      {/* Closes the list: the thread may open beside this composer, which stays mounted. */}
      <PopoverClose
        render={<button type="button" />}
        data-fork-monitoring-task
        aria-label={`Open ${task.label}`}
        onClick={() => props.onOpenThread(childThreadId)}
      >
        {task.subagent === undefined ? (
          <span className="min-w-0 flex-1 truncate">{task.label}</span>
        ) : (
          <SubagentTaskIdentity member={task.subagent} environmentId={props.environmentId} />
        )}
        <ArrowUpRightIcon aria-hidden className="size-3.5 shrink-0 text-foreground" />
      </PopoverClose>
    </li>
  );
}

/** A subagent's row wears its transcript card's header: tile, title over model, elapsed. */
function SubagentTaskIdentity(props: {
  readonly member: ForkSubagentTreeRow;
  readonly environmentId: EnvironmentId;
}) {
  const { member } = props;
  const effort = useForkSubagentEffort(member, props.environmentId);
  return (
    <>
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <ForkSubagentIdentity member={member} effort={effort} environmentId={props.environmentId} />
      </span>
      {member.startedAt ? (
        <span className="shrink-0 text-xs font-medium text-foreground tabular-nums">
          <AgentElapsed agent={member} />
        </span>
      ) : null}
    </>
  );
}

/** A subagent task row's identity: the provider's mark in a tile with the status mark in its
    corner, the title over the model and effort. @public — Storybook draws it. */
export function ForkSubagentIdentity(props: {
  readonly member: ForkSubagentTreeRow;
  readonly effort?: string | null | undefined;
  readonly titleId?: string | undefined;
  readonly environmentId: EnvironmentId;
}) {
  const { member, titleId, environmentId } = props;
  const remote = member.remote;
  const failed = member.mark === "failed";
  const markDriver = forkSubagentMarkDriver(member);
  // The status is the tile's badge; the line under the title says what it runs on.
  const spec = [formatForkSubagentModel(member.model), props.effort].filter(Boolean).join(" · ");
  return (
    <>
      <span
        aria-hidden
        data-fork-task-tile
        className="relative flex size-8 shrink-0 items-center justify-center"
      >
        <ForkProviderMarkOr
          driver={markDriver}
          size="1.25rem"
          fallback={
            <EnvironmentSubagentAvatar
              environmentId={environmentId}
              providerInstanceId={member.providerInstanceId}
              driver={member.driver}
              remote={remote}
              className="size-5 rounded-none border-0 bg-transparent ring-0"
              iconClassName="size-5"
            />
          }
        />
        {markDriver !== null && hasForkProviderMark(markDriver) ? (
          // As the model picker does: the resolved avatar over the mark, glyph hidden, draws the
          // instance badge alone when shouldShowInstanceBadge asks for one, in the corner the
          // status mark leaves free.
          <EnvironmentSubagentAvatar
            environmentId={environmentId}
            providerInstanceId={member.providerInstanceId}
            driver={member.driver}
            className="absolute inset-0 size-auto rounded-none border-0 bg-transparent ring-0"
            // The tab hangs off this box's bottom right, so a short box at the top puts it up there.
            providerIconClassName="absolute top-0 left-0 h-1 w-5"
            iconClassName="hidden"
          />
        ) : null}
        <span className="absolute -right-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full bg-card">
          <span className="flex scale-75 items-center justify-center">
            <SidebarV2StatusMark
              status={forkSubagentStatusMark(member.mark)}
              seed={member.id}
              idle="dot"
            />
          </span>
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
        <span id={titleId} className="w-full min-w-0 truncate text-sm leading-5 text-foreground">
          {member.title}
        </span>
        <span
          className={cn(
            "w-full min-w-0 truncate text-xs leading-4",
            failed && !spec ? "text-sidebar-v2-status-failed" : "text-muted-foreground",
          )}
        >
          {spec || member.statusLabel}
          {remote !== undefined ? ` · on ${remote.label}` : null}
        </span>
      </span>
    </>
  );
}
