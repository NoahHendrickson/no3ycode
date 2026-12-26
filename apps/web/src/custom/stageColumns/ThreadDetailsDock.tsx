/**
 * The thread details as a stage column of their own, between the conversation and the right
 * panel — see `.fork/customizations.yaml#fork-details-side-panel`. This is the column alone:
 * ThreadDetailsCard, which upstream renders inside the chat, portals the rows into `bodyRef`.
 */
import { useGT } from "gt-react";
import { useSyncExternalStore } from "react";

import { PreviewPanelShell } from "~/components/preview/PreviewPanelShell";
import { ScrollArea } from "~/components/ui/scroll-area";
import { isElectron } from "~/env";
import { usePreviewPanelInlineSize } from "~/hooks/usePreviewPanelInlineSize";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { usePanelAnimationSettings, usePanelPresence } from "~/panelAnimations";

import {
  DETAILS_PANEL_MIN_WIDTH,
  type StageColumnsBeside,
  stageFitsDetailsPanel,
} from "../bots/stagePanels";
import { StagePanelCloseButton } from "./StagePanelCloseButton";

const DETAILS_PANEL_DEFAULT_WIDTH = 300;

// The chat view reads this on every render, so a streaming thread must not force a layout for it.
const rowWidths = new WeakMap<HTMLElement, number>();

function rowWidth(row: HTMLElement): number {
  const known = rowWidths.get(row);
  if (known !== undefined) return known;
  const width = row.clientWidth;
  rowWidths.set(row, width);
  return width;
}

/** Whether the stage row seats the details beside the conversation; else they are a popover. */
export function useThreadDetailsFitStage(
  row: HTMLElement | null,
  beside: StageColumnsBeside,
): boolean {
  return useSyncExternalStore(
    (onChange) =>
      row === null
        ? () => {}
        : observeResize(row, (entries) => {
            const entry = entries.at(-1);
            if (!entry) return;
            rowWidths.set(row, entry.contentRect.width);
            onChange();
          }),
    () => row !== null && stageFitsDetailsPanel(rowWidth(row), beside),
  );
}

interface ThreadDetailsDockProps {
  readonly row: HTMLElement | null;
  readonly threadKey: string;
  readonly open: boolean;
  /** Its header is the one under Windows' caption buttons. */
  readonly ownsTitleBarInset: boolean;
  readonly bodyRef: (element: HTMLElement | null) => void;
  readonly onClose: () => void;
}

export function ThreadDetailsDock(props: ThreadDetailsDockProps) {
  const { active, durationMs } = usePanelAnimationSettings();
  const { present } = usePanelPresence(
    props.open,
    props.threadKey,
    active,
    props.threadKey,
    durationMs,
  );
  return present ? <ThreadDetailsColumn {...props} /> : null;
}

function ThreadDetailsColumn({
  row,
  threadKey,
  open,
  ownsTitleBarInset,
  bodyRef,
  onClose,
}: ThreadDetailsDockProps) {
  const gt = useGT();
  const title = gt`Thread details`;
  const inlineSize = usePreviewPanelInlineSize({
    container: row,
    widthStorageKey: "t3code:fork:details-panel-width",
    defaultWidth: DETAILS_PANEL_DEFAULT_WIDTH,
    floorWidth: DETAILS_PANEL_MIN_WIDTH,
  });
  return (
    <PreviewPanelShell mode="inline" open={open} inlineSize={inlineSize}>
      <aside
        {...workspaceAreaProps("details", 3, title)}
        data-workspace-focus-key={`details:${threadKey}`}
        data-thread-details-panel="inline"
        className="flex min-h-0 flex-1 flex-col outline-none"
      >
        <div
          className={cn(
            // The title and the close button sit on the rows' two icon columns.
            "flex h-(--workspace-topbar-height) min-h-(--workspace-topbar-height) shrink-0 items-center gap-1 border-b border-border ps-4.75 pe-3.25",
            isElectron && "drag-region",
            isElectron && ownsTitleBarInset && "wco:pr-(--workspace-native-controls-inset)",
          )}
          data-fork-details-panel-header=""
        >
          <h2 className="min-w-0 flex-1 truncate text-sm font-normal text-foreground">{title}</h2>
          <StagePanelCloseButton
            /* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
            label="Close thread details"
            onClose={onClose}
          />
        </div>
        {/* Takes the focus an open asks for, ahead of the close button. */}
        <div tabIndex={-1} data-workspace-focus-default="" className="min-h-0 flex-1 outline-none">
          <ScrollArea scrollFade>
            {/* As tall as the column, so its empty space takes the rows' context menu too. */}
            <div ref={bodyRef} className="flex min-h-full flex-col" />
          </ScrollArea>
        </div>
      </aside>
    </PreviewPanelShell>
  );
}
