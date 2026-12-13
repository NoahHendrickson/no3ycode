/**
 * The no3y thread pill's status — see `.fork/customizations.yaml#no3y-mobile-redesign`.
 * Upstream moved working, compacting, background work and snooze/settle into the feed; the
 * Mac-style pill keeps them, rebuilt here in the pill's old order from what upstream still computes.
 * Syncing is not here: upstream shows it in the thread header, which the no3y header keeps.
 */
import type { EnvironmentConnectionPhase } from "@t3tools/client-runtime/connection";
import { msg } from "gt-react-native";

import type { MessageResolver } from "../src/i18n/messages";
import type {
  FloatingStatusAction,
  FloatingWorkingStatus,
} from "../src/features/threads/floating-working-status";

type UpstreamConnection = Extract<FloatingWorkingStatus, { readonly kind: "connection" }>;

export type No3yPillStatus =
  | Exclude<FloatingWorkingStatus, { readonly kind: "connection" }>
  | (UpstreamConnection & { readonly tone: "reconnecting" | "unavailable" })
  | { readonly kind: "working"; readonly startedAt: string }
  | { readonly kind: "compacting" }
  | {
      readonly kind: "background";
      readonly label: string;
      readonly accessibilityLabel: string;
      readonly waiting: boolean;
      readonly onPress: () => void;
      readonly action: FloatingStatusAction;
    }
  | {
      readonly kind: "lifecycle";
      readonly state: "snoozed" | "settled" | "woke";
      readonly label: string;
      readonly action: FloatingStatusAction;
    };

export interface No3yPillStatusInput {
  readonly upstream: FloatingWorkingStatus | null;
  readonly retryStatus: "approval" | "waiting" | "visible";
  readonly lastConnection: "initial" | "connected" | "unavailable";
  readonly environmentLabel: string | null;
  readonly onReconnect: () => void;
  readonly resolve: MessageResolver;
  readonly connectionState: EnvironmentConnectionPhase;
  /** False while a pending request, a thread start or a failed start owns the slot. */
  readonly open: boolean;
  readonly compacting: boolean;
  readonly workingSince: string | null;
  readonly background: Omit<Extract<No3yPillStatus, { kind: "background" }>, "kind"> | null;
  readonly lifecycle: Omit<Extract<No3yPillStatus, { kind: "lifecycle" }>, "kind"> | null;
}

/** The feed's closing status lines, which the pill carries instead. */
export const NO3Y_NO_STATUS_LINES: ReadonlyArray<never> = [];

export function no3yPillStatus(input: No3yPillStatusInput): No3yPillStatus | null {
  const { upstream } = input;
  // Manual Reconnect and a failed foreground probe both restart at "connecting".
  const retrying =
    input.connectionState === "connecting" || input.connectionState === "reconnecting";
  const retryOverdue =
    retrying &&
    input.retryStatus !== "approval" &&
    (input.lastConnection === "unavailable" ||
      (input.retryStatus === "visible" &&
        (input.connectionState === "reconnecting" || input.lastConnection === "connected")));
  if (upstream?.kind === "connection" || retryOverdue) {
    const connection = upstream?.kind === "connection" ? upstream : null;
    const environment = input.environmentLabel ?? input.resolve(msg("Environment"));
    return {
      kind: "connection",
      tone: retrying && !retryOverdue ? "reconnecting" : "unavailable",
      label: connection?.label ?? input.resolve(msg`${{ environment }} is disconnected`),
      onPress: connection?.onPress ?? input.onReconnect,
    };
  }
  if (upstream?.kind === "stop" || upstream?.kind === "preparing") return upstream;
  if (!input.open) return null;
  if (upstream?.kind === "child-input") return upstream;
  if (input.compacting) return { kind: "compacting" };
  if (input.workingSince !== null) return { kind: "working", startedAt: input.workingSince };
  if (input.background !== null) return { kind: "background", ...input.background };
  if (input.lifecycle !== null) return { kind: "lifecycle", ...input.lifecycle };
  return upstream;
}
