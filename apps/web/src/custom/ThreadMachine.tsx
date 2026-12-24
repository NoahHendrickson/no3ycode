import type { EnvironmentId, EnvironmentMachineKind } from "@t3tools/contracts";

import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { EnvironmentMachineIcon } from "~/components/EnvironmentMachineIcon";
import { useEnvironmentIdentities, useEnvironmentMachines } from "~/state/environments";

import { CloudIcon } from "./icons/lucide-hugeicons";

type Machine = { readonly label: string; readonly kind: EnvironmentMachineKind };

/** Naming the machine adds little until several are saved. */
export function useShowsThreadMachines(): boolean {
  return useEnvironmentIdentities().length >= 2;
}

/** Null for a row that names no machine. */
export function useThreadMachine(environmentId: EnvironmentId | null, linkedLabel?: string | null) {
  const shows = useShowsThreadMachines();
  const saved = useEnvironmentIdentities();
  const machines = useEnvironmentMachines();
  if (!shows || environmentId === null) return null;
  const label = saved.find((entry) => entry.environmentId === environmentId)?.label ?? linkedLabel;
  return label ? { label, kind: machines.get(environmentId) ?? "server" } : null;
}

const labelClass = {
  icon: "sr-only",
  name: "max-w-36 truncate",
  wrap: "wrap-anywhere whitespace-normal",
  // Measure the available row width on the enclosing @container/thread.
  fit: "sr-only max-w-24 @sm/thread:not-sr-only @sm/thread:truncate",
};

type Display = {
  readonly mode: keyof typeof labelClass;
  readonly tooltip?: boolean;
  /** The name leads, so the icon holds its place beside the row's status mark. */
  readonly iconLast?: boolean;
};

export function ThreadMachine(props: Display & { readonly environmentId: EnvironmentId }) {
  const machine = useThreadMachine(props.environmentId);
  return <ThreadMachineLabel {...props} machine={machine} />;
}

export function ThreadMachineLabel(props: Display & { readonly machine: Machine | null }) {
  const { machine, mode } = props;
  if (!machine) return null;
  const icon = (
    <EnvironmentMachineIcon aria-hidden kind={machine.kind} className="size-3 shrink-0" />
  );
  const content = (
    <>
      {props.iconLast ? null : icon}
      <span className={labelClass[mode]}>{machine.label}</span>
      {props.iconLast ? icon : null}
    </>
  );
  const className =
    "inline-flex max-w-full shrink-0 items-center gap-1 text-sidebar-label text-muted-foreground";
  return props.tooltip ? (
    <SharedTooltipTrigger
      label={machine.label}
      render={<span data-fork-thread-machine="" className={className} />}
    >
      {content}
    </SharedTooltipTrigger>
  ) : (
    <span data-fork-thread-machine="" className={className}>
      {content}
    </span>
  );
}

/**
 * Where a one-line card's thread runs, directly left of its status mark (owner, 2026-12-22), so
 * the two line up down the list with or without a PR. A laptop on every local row adds little
 * until there are several saved machines, so with one only a remote row draws its cloud.
 */
export function SidebarV2ThreadCardMachineMark(props: {
  readonly machine: Machine | null;
  readonly isRemote: boolean;
}) {
  if (props.machine === null && !props.isRemote) return null;
  return (
    <span
      data-testid="sidebar-v2-card-machine-mark"
      data-fork-thread-card-meta=""
      className="flex shrink-0 items-center text-sidebar-meta text-muted-foreground"
    >
      {props.machine ? (
        <ThreadMachineLabel iconLast machine={props.machine} mode="fit" />
      ) : (
        <>
          <span className="sr-only">Remote</span>
          <CloudIcon aria-hidden className="size-3 shrink-0" />
        </>
      )}
    </span>
  );
}
