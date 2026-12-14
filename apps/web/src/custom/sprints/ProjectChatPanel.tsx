import { type ReactNode, useSyncExternalStore } from "react";

import { PreviewPanelShell } from "~/components/preview/PreviewPanelShell";
import type { PreviewPanelInlineSize } from "~/hooks/usePreviewPanelInlineSize";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "~/hooks/useResizableWidth";
import { observeResize } from "~/lib/observeResize";

import {
  BOT_THREADS_PANEL_MIN_WIDTH,
  CONVERSATION_MIN_BESIDE_TWO_PANELS,
  otherInlinePanelsWidth,
  PROJECT_CHAT_MIN_WIDTH,
  stageChatColumn,
} from "../bots/stagePanels";
import { trackForkPanelLiquidGlass } from "../forkPanelLiquidGlass";
import { SPRINT_PANEL_DEFAULT_WIDTH } from "./sprintPanelState";

export function useLeadRoom<T>(row: HTMLElement | null, select: (room: number) => T) {
  const column = row && stageChatColumn(row);
  return useSyncExternalStore(
    (notify) => {
      if (!row || !column) return () => {};
      return observeResize([row, column], notify);
    },
    () => {
      if (!row || !column) return select(0);
      const panel = row.querySelector<HTMLElement>(':scope > [data-preview-panel-side="left"]');
      return select(row.clientWidth - otherInlinePanelsWidth(row, panel ?? column, "minimum"));
    },
  );
}

// On the project route the resizable shell holds Threads on the right. In both layouts
// the divider stores the width of the project conversation to its left.
export function ProjectChatPanel(props: {
  row: HTMLElement | null;
  open: boolean;
  children: ReactNode;
  threads?: "fill" | PreviewPanelInlineSize;
}) {
  const column = props.threads === "fill" && props.row ? stageChatColumn(props.row) : null;
  const room = useLeadRoom(props.threads ? null : props.row, (available) => available);
  const { width, handlers } = useResizableWidth({
    storageKey: "t3code:fork:project-chat-width",
    defaultWidth: SPRINT_PANEL_DEFAULT_WIDTH,
    minWidth: PROJECT_CHAT_MIN_WIDTH,
    maxWidth: props.threads
      ? Infinity
      : Math.max(PROJECT_CHAT_MIN_WIDTH, room - CONVERSATION_MIN_BESIDE_TWO_PANELS),
    sibling: column ? { column, panelMinWidth: BOT_THREADS_PANEL_MIN_WIDTH } : undefined,
    edge: "right",
  });
  if (props.threads === "fill" && !column) return null;
  const observeRow = (host: HTMLElement) => {
    if (!column || !props.row) return () => {};
    const stopGlass = trackForkPanelLiquidGlass(host, props.row);
    column.style.setProperty(RESIZABLE_WIDTH_PROPERTY, `${width}px`);
    column.style.flexBasis = `var(${RESIZABLE_WIDTH_PROPERTY})`;
    column.style.flexGrow = props.open ? "0" : "1";
    return () => {
      column.style.removeProperty(RESIZABLE_WIDTH_PROPERTY);
      column.style.removeProperty("flex-basis");
      column.style.removeProperty("flex-grow");
      stopGlass();
    };
  };
  return (
    <PreviewPanelShell
      mode="inline"
      open={props.open}
      inlineSize={
        props.threads === "fill"
          ? { width: BOT_THREADS_PANEL_MIN_WIDTH, handlers, observeRow, fill: true }
          : (props.threads ?? { side: "left", width, handlers })
      }
    >
      {props.children}
    </PreviewPanelShell>
  );
}
