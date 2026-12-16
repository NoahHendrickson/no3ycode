import type { ScopedThreadRef } from "@t3tools/contracts";

import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";

/** A shortcut to the normal Subagents tab, including when it has no history yet. */
export function useCoordinatorPanel(threadRef: ScopedThreadRef | null) {
  const active = useRightPanelStore((state) => {
    if (!threadRef) return false;
    const panel = selectThreadRightPanelState(state.byThreadKey, threadRef);
    return panel.isOpen && panel.activeSurfaceId === "subagents";
  });
  return {
    open: active,
    onToggle: () => {
      if (!threadRef) return;
      const panel = useRightPanelStore.getState();
      if (active) panel.close(threadRef);
      else panel.open(threadRef, "subagents");
    },
  };
}
