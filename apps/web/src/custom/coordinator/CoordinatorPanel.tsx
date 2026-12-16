import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useGT } from "gt-react";
import { useEffect } from "react";

import { ThreadSubagentsPanel } from "~/components/chat/ThreadSubagentsPanel";
import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import {
  BotThreadsHeader,
  BotThreadsPanelFrame,
  botThreadsPanelRightmost,
  type BotThreadsPanelProps,
} from "../bots/BotThreadsPanel";
import { closeBotThreadsPanel } from "../bots/botThreadsPanelStore";
import { StagePanelCloseButton } from "../stageColumns/StagePanelCloseButton";
import { closeSubagentsLabel, openSubagentsPanel } from "./subagentsPanel";

export function CoordinatorPanel(props: BotThreadsPanelProps) {
  const gt = useGT();
  const { threadRef } = props;
  const legacyTab = useRightPanelStore((state) => {
    const panel = selectThreadRightPanelState(state.byThreadKey, threadRef);
    if (!panel.surfaces.some((surface) => surface.id === "subagents")) return null;
    return panel.isOpen && panel.activeSurfaceId === "subagents";
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- retire saved tabs when upgrading or converting an existing thread
  useEffect(() => {
    if (legacyTab === null) return;
    useRightPanelStore.getState().closeSurface(threadRef, "subagents");
    if (legacyTab) openSubagentsPanel(threadRef);
  }, [legacyTab, threadRef]);

  return (
    <BotThreadsPanelFrame {...props} defaultWidth={380}>
      <BotThreadsHeader
        botKey={scopedThreadKey(threadRef)}
        currentThreadRef={threadRef}
        rightmost={botThreadsPanelRightmost(props)}
        className="justify-between pr-2 pl-3.5"
      >
        <h2 className="text-sm font-medium">{gt`Subagents`}</h2>
        <StagePanelCloseButton
          label={closeSubagentsLabel(gt)}
          onClose={() => closeBotThreadsPanel(threadRef)}
        />
      </BotThreadsHeader>
      <div className="min-h-0 flex-1">
        <ThreadSubagentsPanel key={scopedThreadKey(threadRef)} threadRef={threadRef} />
      </div>
    </BotThreadsPanelFrame>
  );
}
