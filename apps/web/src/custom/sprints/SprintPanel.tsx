/**
 * A sprint's Threads panel — see `.fork/customizations.yaml#fork-sprints`. The shared frame,
 * list, search and controls (bots/BotThreadsPanel) in the body it shares with a coordinator's
 * (bots/BotThreadsChild). List rows use the same child route as the Projects sidebar.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { SideChatParentPanel } from "~/lib/sideChatPane";

import {
  BotThreadsPanelFrame,
  type BotThreadsPanelProps,
  botThreadsPanelRightmost,
} from "../bots/BotThreadsPanel";
import { BotThreadsChildPanelBody } from "../bots/BotThreadsChild";
import { sidebarThreadActions } from "../sidebarActionsBridge";
import {
  openInSprintPanel,
  SPRINT_PANEL_DEFAULT_WIDTH,
  useSprintPanelTab,
} from "./sprintPanelState";
import { ProjectChatPanel } from "./ProjectChatPanel";
import { SprintPanelTabContent, SprintPanelTabStrip } from "./SprintPanelTabs";
import { SprintThreadModel } from "./SprintThreadModel";

export function SprintPanel(
  props: BotThreadsPanelProps & {
    /** The conversation's own panel, which a thread opened here borrows as a side chat does. */
    readonly parentPanel: SideChatParentPanel;
  },
) {
  return (
    <BotThreadsPanelFrame
      {...props}
      defaultWidth={SPRINT_PANEL_DEFAULT_WIDTH}
      renderInline={(open, body, size) => (
        <ProjectChatPanel
          row={props.workspaceLayoutElement}
          open={open}
          threads={
            scopedThreadKey(props.botRef) === scopedThreadKey(props.threadRef) ? "fill" : size
          }
        >
          {body}
        </ProjectChatPanel>
      )}
    >
      <SprintPanelBody
        sprintRef={props.botRef}
        currentThreadRef={props.threadRef}
        rightmost={botThreadsPanelRightmost(props)}
        parentPanel={props.parentPanel}
      />
    </BotThreadsPanelFrame>
  );
}

function SprintPanelBody(props: {
  readonly sprintRef: ScopedThreadRef;
  readonly currentThreadRef: ScopedThreadRef;
  readonly rightmost: boolean;
  readonly parentPanel: SideChatParentPanel;
}) {
  const sprintKey = scopedThreadKey(props.sprintRef);
  const tab = useSprintPanelTab(sprintKey);
  return (
    <BotThreadsChildPanelBody
      ownerRef={props.sprintRef}
      currentThreadRef={props.currentThreadRef}
      rightmost={props.rightmost}
      parentPanel={props.parentPanel}
      // The tabs' track fill stands in for the left inset.
      headerClassName={() => "gap-1 pl-1.5"}
      backLabel="Back to the project's threads"
      // The tabs stand in for the title; the open one names the panel.
      title={<SprintPanelTabStrip sprintKey={sprintKey} tab={tab} />}
      controls={<SprintThreadModel sprintRef={props.sprintRef} />}
      content={
        tab === "threads" ? null : <SprintPanelTabContent sprintRef={props.sprintRef} tab={tab} />
      }
      none="This project has not started any threads."
      openThread={(ref) => {
        const actions = sidebarThreadActions();
        if (actions) actions.openSprintChild(ref);
        else openInSprintPanel(props.sprintRef, ref);
      }}
    />
  );
}
