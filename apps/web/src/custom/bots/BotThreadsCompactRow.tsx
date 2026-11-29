/**
 * A bot panel's thread row on two lines (mark, title and time; then its pull requests and model) —
 * the sprint panel's (`fork-sprints`) and the coordinator's (`fork-coordinator-threads`); a Petal's
 * panel keeps BotThreadsPanel's row.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { type ForkThreadModel, useForkThreadModel } from "../forkThreadModel";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { type BotThreadRowChip, BotThreadRowChips } from "./BotThreadRowChips";
import { BotThreadsRowFrame, useBotThreadsRow } from "./BotThreadsPanel";
import type { BotWorkRow } from "./botWork";

export function BotThreadsCompactRow(props: {
  readonly row: BotWorkRow;
  readonly current: boolean;
  readonly onOpenThread: ((ref: ScopedThreadRef) => void) | undefined;
}) {
  return (
    <BotThreadsCompactRowView
      {...useBotThreadsRow(props.row, props.current, props.onOpenThread)}
      model={useForkThreadModel(props.row.thread)}
    />
  );
}

/** @public — the row as drawn, from plain props; Storybook renders it on its own. Two lines per
    thread: mark, title and time, then its pull request as the composer's chip (its row variant),
    its other merged ones, and the model it runs. */
export function BotThreadsCompactRowView(
  props: Omit<ComponentProps<typeof BotThreadsRowFrame>, "density" | "detail"> & {
    /** Its own pull request, then its other merged ones, newest first. */
    readonly pullRequests: ReadonlyArray<BotThreadRowChip>;
    readonly model: ForkThreadModel | null;
  },
) {
  const { pullRequests, model } = props;
  return (
    <BotThreadsRowFrame
      {...props}
      density="compact"
      detail={
        pullRequests.length === 0 && model === null ? null : (
          // One px under the title, as the sidebar's second lines are (ComposerShell.css).
          <span
            className="flex min-w-0 items-center gap-4 text-sidebar-label"
            data-fork-bot-row-detail=""
          >
            <BotThreadRowChips chips={pullRequests} className="flex shrink-0 items-center gap-1" />
            {model === null ? null : (
              <span className="flex min-w-0 items-center gap-1 overflow-hidden">
                <ForkThreadProviderMark provider={model} />
                <span className="truncate text-foreground">{model.label}</span>
                {model.effort === null ? null : (
                  <span className="shrink-0 text-muted-foreground">{model.effort}</span>
                )}
              </span>
            )}
          </span>
        )
      }
    />
  );
}
