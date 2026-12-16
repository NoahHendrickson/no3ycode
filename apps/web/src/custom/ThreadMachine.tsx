import type { EnvironmentId, EnvironmentMachineKind } from "@t3tools/contracts";

import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { EnvironmentMachineIcon } from "~/components/EnvironmentMachineIcon";
import { useEnvironmentIdentities, useEnvironmentMachines } from "~/state/environments";

type Machine = { readonly label: string; readonly kind: EnvironmentMachineKind };

export function useThreadMachine(environmentId: EnvironmentId, linkedLabel?: string) {
  const saved = useEnvironmentIdentities();
  const machines = useEnvironmentMachines();
  if (saved.length < 2) return null;
  const label = saved.find((entry) => entry.environmentId === environmentId)?.label ?? linkedLabel;
  return label ? { label, kind: machines.get(environmentId) ?? "server" } : null;
}

export function ThreadMachine(props: {
  readonly machine: Machine | null;
  readonly tooltip?: boolean;
  readonly mode?: "icon" | "name";
}) {
  const { machine, mode } = props;
  if (!machine) return null;
  const content = (
    <>
      <EnvironmentMachineIcon aria-hidden kind={machine.kind} className="size-3 shrink-0" />
      <span
        className={
          mode === "icon"
            ? "sr-only"
            : mode === "name"
              ? props.tooltip
                ? "max-w-36 truncate"
                : "wrap-anywhere whitespace-normal"
              : "sr-only max-w-24 @sm/thread:not-sr-only @sm/thread:truncate"
        }
      >
        {machine.label}
      </span>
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
