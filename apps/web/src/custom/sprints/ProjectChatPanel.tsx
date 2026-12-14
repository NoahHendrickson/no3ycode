import { type ReactNode, useSyncExternalStore } from "react";

import { PreviewPanelShell } from "~/components/preview/PreviewPanelShell";
import { useResizableWidth } from "~/hooks/useResizableWidth";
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

export function useLeadRoom<T>(
  row: HTMLElement | null,
  select: (room: number) => T,
  threads = false,
) {
  const column = row && stageChatColumn(row);
  return useSyncExternalStore(
    (notify) => {
      if (!row || !column) return () => {};
      return observeResize([row, column], notify);
    },
    () => {
      if (!row || !column) return select(0);
      const panel = row.querySelector<HTMLElement>(
        threads
          ? ":scope > [data-preview-panel-fill]"
          : ':scope > [data-preview-panel-side="left"]',
      );
      return select(
        row.clientWidth -
          otherInlinePanelsWidth(row, panel ?? column, threads ? "current" : "minimum"),
      );
    },
  );
}

// On the project route the resizable shell holds Threads on the right. In both layouts
// the divider stores the width of the project conversation to its left.
export function ProjectChatPanel(props: {
  row: HTMLElement | null;
  open: boolean;
  children: ReactNode;
  threads?: boolean;
}) {
  const room = useLeadRoom(props.row, (available) => available, props.threads);
  const minSibling = props.threads
    ? BOT_THREADS_PANEL_MIN_WIDTH
    : CONVERSATION_MIN_BESIDE_TWO_PANELS;
  const maxWidth = Math.max(PROJECT_CHAT_MIN_WIDTH, room - minSibling);
  const { width, handlers } = useResizableWidth({
    storageKey: "t3code:fork:project-chat-width",
    defaultWidth: SPRINT_PANEL_DEFAULT_WIDTH,
    minWidth: PROJECT_CHAT_MIN_WIDTH,
    maxWidth,
    edge: "right",
  });
  const observeRow = (host: HTMLElement) =>
    props.row ? trackForkPanelLiquidGlass(host, props.row) : () => {};
  return (
    <PreviewPanelShell
      mode="inline"
      open={props.open}
      inlineSize={
        props.threads
          ? { width, handlers, observeRow, remainingFrom: room }
          : { side: "left", width, handlers }
      }
    >
      {props.children}
    </PreviewPanelShell>
  );
}
