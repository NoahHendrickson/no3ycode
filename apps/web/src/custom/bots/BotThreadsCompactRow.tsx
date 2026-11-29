/**
 * A bot panel's thread card (mark, title and time; then its pull requests and model; then what it
 * is doing, under the mark's arm) —
 * the sprint panel's (`fork-sprints`) and the coordinator's (`fork-coordinator-threads`); a Petal's
 * panel keeps BotThreadsPanel's row.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { PullRequestRowChip } from "../ComposerPullRequestChip";
import { type ForkThreadModel, useForkThreadModel } from "../forkThreadModel";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { threadRowLiveState } from "../threadLaunchCards/threadLaunch.logic";
import { BotThreadsRowFrame, useBotThreadsRow } from "./BotThreadsPanel";
import type { BotWorkRow } from "./botWork";
import { useBotThreadsRowLiveLine } from "./useBotThreadsRowLiveLine";

export function BotThreadsCompactRow(props: {
  readonly row: BotWorkRow;
  readonly current: boolean;
  readonly onOpenThread: ((ref: ScopedThreadRef) => void) | undefined;
}) {
  const { thread, card } = props.row;
  const working = card.topStatus?.mark === "working";
  // The thread's working line, else the background work it waits on ("Waiting on CI").
  const liveLine = useBotThreadsRowLiveLine(
    scopeThreadRef(thread.environmentId, thread.id),
    working,
  );
  return (
    <BotThreadsCompactRowView
      {...useBotThreadsRow(props.row, props.current, props.onOpenThread)}
      model={useForkThreadModel(thread)}
      statusLine={liveLine ?? threadRowLiveState(thread, card.status).activity}
    />
  );
}

/** The thread's own chip and one merged one; more fold into "+N", so the line fits the narrowest
    panel. */
const ROW_CHIP_LIMIT = 2;

/** @public — the card as drawn, from plain props; Storybook renders it on its own: mark, title
    and time, then its pull request as the composer's chip (its row variant), its other merged
    ones, and the model it runs, then `statusLine` under the mark's arm. */
export function BotThreadsCompactRowView(
  props: Omit<ComponentProps<typeof BotThreadsRowFrame>, "density" | "detail"> & {
    /** Its own pull request, then its other merged ones, newest first. */
    readonly pullRequests: ReadonlyArray<ComponentProps<typeof PullRequestRowChip>>;
    readonly model: ForkThreadModel | null;
  },
) {
  const { pullRequests, model } = props;
  const hiddenMerged = pullRequests.length - ROW_CHIP_LIMIT;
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
            {pullRequests.length === 0 ? null : (
              <span className="flex shrink-0 items-center gap-1">
                {pullRequests.slice(0, ROW_CHIP_LIMIT).map((pullRequest, index) => (
                  // oxlint-disable-next-line react/no-array-index-key -- positional: own chip, then newest merged
                  <PullRequestRowChip key={index} {...pullRequest} render={<span />} />
                ))}
                {hiddenMerged > 0 ? (
                  <span className="text-muted-foreground tabular-nums">
                    <span aria-hidden>+{hiddenMerged}</span>
                    {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
                    <span className="sr-only">{`${hiddenMerged} more merged`}</span>
                  </span>
                ) : null}
              </span>
            )}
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
