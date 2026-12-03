/**
 * A bot panel's thread card (mark, title and time; then its pull requests and model; then what it
 * is doing, under the mark's arm) —
 * the sprint panel's (`fork-sprints`) and the coordinator's (`fork-coordinator-threads`).
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { forkThinkingWord } from "@t3tools/shared/forkThinkingWords";
import { isPullRequestWatchTask } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import type { ComponentProps } from "react";

import { backgroundWork } from "@t3tools/client-runtime/fork-background-work";
import { type ForkThreadModel, useForkThreadModel } from "../forkThreadModel";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { BotPullRequestMark } from "./BotPullRequestMark";
import { BotThreadRowTrailing } from "./BotThreadRowActions";
import { type BotThreadRowChip, BotThreadRowChips } from "./BotThreadRowChips";
import { BotThreadsRowFrame, useBotThreadsRow } from "./BotThreadsPanel";
import type { BotWorkRow } from "./botWork";
import { useBotThreadsRowLiveLine } from "./useBotThreadsRowLiveLine";

export function BotThreadsCompactRow(props: {
  readonly row: BotWorkRow;
  readonly current: boolean;
  /** The panel's Compact cards setting: the title line alone. */
  readonly compact: boolean;
  readonly onOpenThread: ((ref: ScopedThreadRef) => void) | undefined;
}) {
  const { thread, card } = props.row;
  const working = card.topStatus?.mark === "working";
  const ref = scopeThreadRef(thread.environmentId, thread.id);
  const liveLine = useBotThreadsRowLiveLine(ref, working && !props.compact);
  const rowProps = useBotThreadsRow(props.row, props.current, props.onOpenThread);
  const statusLine =
    liveLine ??
    backgroundWork(thread.pendingBackgroundTasks.filter((task) => !isPullRequestWatchTask(task)))
      .activity ??
    // What the working line says before a thought or tool arrives; it also holds the card's
    // height through a new prompt.
    (working ? forkThinkingWord(`${scopedThreadKey(ref)}:${thread.latestUserMessageAt}`) : null);
  return (
    <BotThreadsCompactRowView
      {...rowProps}
      model={useForkThreadModel(thread)}
      statusLine={statusLine}
      compact={props.compact}
      trailing={<BotThreadRowTrailing thread={thread} time={rowProps.time} />}
    />
  );
}

/** @public — the card as drawn, from plain props; Storybook renders it on its own: mark, title
    and time, then its pull request as the composer's chip (its row variant), its other merged
    ones, and the model it runs, then `statusLine` under the mark's arm. */
export function BotThreadsCompactRowView(
  props: Omit<ComponentProps<typeof BotThreadsRowFrame>, "detail" | "arm"> & {
    /** Its own pull request, then its other merged ones, newest first. */
    readonly pullRequests: ReadonlyArray<BotThreadRowChip>;
    readonly model: ForkThreadModel | null;
    /** What the thread is doing, under the mark's arm; null draws no third line. */
    readonly statusLine: string | null;
    /** The title line alone, its own pull request riding ahead of the time as the sidebar's
        compact card's badge does. */
    readonly compact?: boolean;
  },
) {
  const { pullRequests, model, statusLine } = props;
  if (props.compact === true) {
    const own = pullRequests[0];
    return (
      <BotThreadsRowFrame
        {...props}
        detail={null}
        trailing={
          own === undefined ? (
            props.trailing
          ) : (
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-sidebar-label text-muted-foreground">
                <BotPullRequestMark number={own.number} state={own.state ?? null} />
              </span>
              {props.trailing}
            </span>
          )
        }
      />
    );
  }
  const second =
    pullRequests.length === 0 && model === null ? null : (
      // One px under the title, as the sidebar's second lines are (ComposerShell.css).
      <span
        className="flex min-w-0 items-center gap-4 text-sidebar-label"
        data-fork-bot-row-detail=""
      >
        <BotThreadRowChips chips={pullRequests} className="flex shrink-0 items-center gap-1" />
        {model === null ? null : (
          <span className="flex min-w-0 items-center gap-1 overflow-hidden">
            <ForkThreadProviderMark provider={model} size="sm" />
            <span className="truncate text-foreground">{model.label}</span>
            {model.effort === null ? null : (
              <span className="shrink-0 text-muted-foreground">{model.effort}</span>
            )}
          </span>
        )}
      </span>
    );
  return (
    <BotThreadsRowFrame
      {...props}
      arm={statusLine !== null}
      detail={
        statusLine === null ? (
          second
        ) : (
          <span className="flex min-w-0 flex-col gap-1.5">
            {second}
            <span
              className="min-w-0 truncate ps-2.5 text-sidebar-meta text-muted-foreground"
              data-fork-bot-row-status=""
            >
              {statusLine}
            </span>
          </span>
        )
      }
    />
  );
}
