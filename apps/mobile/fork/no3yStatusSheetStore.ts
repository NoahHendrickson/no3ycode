/** Per-thread status sheet store (`.fork/customizations.yaml#no3y-mobile-redesign`). */
import type { PendingBackgroundWorkItem } from "@t3tools/client-runtime/state/thread-execution";
import type { OrchestrationV2Subagent } from "@t3tools/contracts/orchestrationV2";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useSyncExternalStore } from "react";

import type { FloatingStatusAction } from "../src/features/threads/floating-working-status";
import type { No3yPillStatus } from "./no3yPillStatus";

export interface No3yStatusOpener {
  readonly count: number;
  readonly onPress: () => void;
}

export interface No3yStatusSheetModel {
  readonly environmentId: EnvironmentId;
  readonly status: No3yPillStatus | null;
  readonly extension: { readonly label: string; readonly onPress: () => void } | null;
  readonly background: {
    readonly items: ReadonlyArray<PendingBackgroundWorkItem>;
    /** Stops every background task; only offered while nothing else is running. */
    readonly stop: FloatingStatusAction | null;
    readonly onOpenDetails: () => void;
  } | null;
  readonly subagents: {
    readonly thread: ScopedThreadRef;
    readonly list: ReadonlyArray<OrchestrationV2Subagent>;
    /** The Agents sheet, which groups a workflow's members under it. */
    readonly onOpenAll: () => void;
  } | null;
  readonly childInputs: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly needs: "approval" | "input";
    readonly onOpen: () => void;
  }>;
  readonly queue: No3yStatusOpener | null;
  readonly devicePreview: No3yStatusOpener | null;
  readonly browserPreview: No3yStatusOpener | null;
}

const models = new Map<string, No3yStatusSheetModel>();
const listenersByThread = new Map<string, Set<() => void>>();

export function hasNo3yStatusSheetListener(threadKey: string): boolean {
  const set = listenersByThread.get(threadKey);
  return set !== undefined && set.size > 0;
}

export function publishNo3yStatusSheet(threadKey: string, model: No3yStatusSheetModel | null) {
  if (model === null) models.delete(threadKey);
  else models.set(threadKey, model);
  const listeners = listenersByThread.get(threadKey);
  if (!listeners || listeners.size === 0) return;
  for (const listener of listeners) listener();
}

export function useNo3yStatusSheetModel(threadKey: string): No3yStatusSheetModel | null {
  return useSyncExternalStore(
    (listener) => {
      let set = listenersByThread.get(threadKey);
      if (set === undefined) {
        set = new Set();
        listenersByThread.set(threadKey, set);
      }
      set.add(listener);
      return () => {
        set.delete(listener);
        if (set.size === 0) listenersByThread.delete(threadKey);
      };
    },
    () => models.get(threadKey) ?? null,
  );
}
