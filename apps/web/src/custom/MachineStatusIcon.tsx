/**
 * The composer's machine mark: the machine's icon with its connection as a dot on the
 * bottom-right corner, no name beside it — see `.fork/customizations.yaml#fork-composer-shell`.
 * Callers put `useMachineStatusLabel` in the tooltip and in screen-reader text.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  connectionStatusTitle,
  type EnvironmentConnectionPresentation,
} from "@t3tools/client-runtime/connection";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { useMessages } from "gt-react";

import { connectionPhaseDotClassName } from "~/components/ConnectionStatusDot";
import { EnvironmentMachineIcon } from "~/components/EnvironmentMachineIcon";
import { cn } from "~/lib/utils";
import { environmentPresentations } from "~/state/presentation";

/** One machine's connection. Its config updates and other machines' changes do not re-render. */
export function useMachineConnection(
  environmentId: EnvironmentId,
): EnvironmentConnectionPresentation | null {
  return useAtomValue(
    environmentPresentations.presentationAtom(environmentId),
    (presentation) => presentation?.connection ?? null,
  );
}

/** "MacBook Pro · Connected", or the name alone for a machine this client no longer lists. */
export function useMachineStatusLabel(
  name: string,
  connection: EnvironmentConnectionPresentation | null,
): string {
  const messages = useMessages();
  return connection ? `${name} · ${connectionStatusTitle(connection, messages)}` : name;
}

export function MachineStatusIcon(props: {
  readonly machine: EnvironmentMachineKind;
  readonly connection: EnvironmentConnectionPresentation | null;
}) {
  return (
    <span aria-hidden className="relative flex size-3.5 shrink-0">
      <span
        className="flex size-full"
        style={{
          maskImage:
            "radial-gradient(circle at 100% calc(100% - 0.25 * var(--spacing)), transparent calc(1.05 * var(--spacing)), black calc(1.15 * var(--spacing)))",
        }}
      >
        <EnvironmentMachineIcon kind={props.machine} className="size-full" />
      </span>
      <span
        data-fork-machine-dot=""
        className={cn(
          "absolute -right-0.75 -bottom-0.5 size-1.5 rounded-full",
          connectionPhaseDotClassName(props.connection?.phase ?? "available"),
        )}
      />
    </span>
  );
}
