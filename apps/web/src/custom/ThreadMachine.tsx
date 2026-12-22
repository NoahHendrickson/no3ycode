import type { EnvironmentId, EnvironmentMachineKind } from "@t3tools/contracts";

import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { EnvironmentMachineIcon } from "~/components/EnvironmentMachineIcon";
import { useEnvironmentIdentities, useEnvironmentMachines } from "~/state/environments";

type Machine = { readonly label: string; readonly kind: EnvironmentMachineKind };

export function useThreadMachine(environmentId: EnvironmentId, linkedLabel?: string | null) {
  const saved = useEnvironmentIdentities();
  const machines = useEnvironmentMachines();
  if (saved.length < 2) return null;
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
