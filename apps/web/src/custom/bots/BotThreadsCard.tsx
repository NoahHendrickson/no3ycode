/**
 * A bot panel's thread card — the sprint panel's (`fork-sprints`) and the coordinator's
 * (`fork-coordinator-threads`): mark, title, time and provider mark over one muted line of what
 * it is doing or its state. With Detailed cards, its pull requests and model under the title and
 * what it is doing under the mark's arm; with Compact cards, its title line alone.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { forkThinkingWord } from "@t3tools/shared/forkThinkingWords";
import { isPullRequestWatchTask } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import type { ComponentProps, ReactNode } from "react";

import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { cn } from "~/lib/utils";

import { backgroundWork } from "@t3tools/client-runtime/fork-background-work";
import { type ForkThreadModel, useForkThreadModel } from "../forkThreadModel";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { SidebarV2ThreadCardCompactMarks } from "../SidebarV2ThreadCardCompactMarks";
import { BotPullRequestMark } from "./BotPullRequestMark";
import { BotThreadRowTrailing } from "./BotThreadRowActions";
import { type BotThreadRowChip, BotThreadRowChips } from "./BotThreadRowChips";
import { BotThreadsRowFrame, useBotThreadsRow } from "./BotThreadsPanel";
import type { BotThreadsCardLayout } from "./botThreadsCardLayout";
import type { BotWorkRow } from "./botWork";
import { useBotThreadsRowLiveLine } from "./useBotThreadsRowLiveLine";
import { useBotThreadsRowQuestion } from "./useBotThreadsRowQuestion";

export function BotThreadsCard(props: {
  readonly row: BotWorkRow;
  readonly current: boolean;
  /** The panel's card layout setting. */
  readonly layout: BotThreadsCardLayout;
  readonly onOpenThread: ((ref: ScopedThreadRef) => void) | undefined;
}) {
  const { thread, card } = props.row;
  const { layout } = props;
  const working = card.topStatus?.mark === "working";
  const ref = scopeThreadRef(thread.environmentId, thread.id);
  const liveLine = useBotThreadsRowLiveLine(ref, working && layout !== "compact");
  const question = useBotThreadsRowQuestion(ref, layout === "simple" && card.kind === "input");
  const rowProps = useBotThreadsRow(props.row, props.current, props.onOpenThread);
  const model = useForkThreadModel(thread);
  const statusLine =
    layout === "compact"
      ? null
      : (liveLine ??
        backgroundWork(
          thread.pendingBackgroundTasks.filter((task) => !isPullRequestWatchTask(task)),
        ).activity ??
        // What the working line says before a thought or tool arrives; it also holds the card's
        // height through a new prompt.
        (working
          ? forkThinkingWord(`${scopedThreadKey(ref)}:${thread.latestUserMessageAt}`)
          : null));
  return (
    <BotThreadsCardView
      {...rowProps}
      model={model}
      statusLine={statusLine}
      question={question}
      layout={layout}
      trailing={<BotThreadRowTrailing thread={thread} time={rowProps.time} />}
    />
  );
}

type BotThreadsCardViewProps = Omit<
  ComponentProps<typeof BotThreadsRowFrame>,
  "detail" | "arm" | "marks" | "end"
> & {
  /** Its own pull request, then its other merged ones, newest first. */
  readonly pullRequests: ReadonlyArray<BotThreadRowChip>;
  readonly model: ForkThreadModel | null;
  /** What the thread is doing; null shows its state (simple), or no third line (detailed). */
  readonly statusLine: string | null;
  /** A simple card that needs input: its open question in place of the status, on up to two lines. */
  readonly question: string | null;
  readonly layout: BotThreadsCardLayout;
};

/** @public — the card from plain props (Storybook), in one of the panel's layouts. */
export function BotThreadsCardView(props: BotThreadsCardViewProps) {
  switch (props.layout) {
    case "simple":
      return <SimpleCard {...props} />;
    case "detailed":
      return (
        <BotThreadsRowFrame
          {...props}
          arm={props.statusLine !== null}
          detail={cardDetail(props.pullRequests, props.model, props.statusLine)}
        />
      );
    case "compact":
      return <CompactCard {...props} />;
  }
}

/** The title line, ending in the provider's tile, over the pull request's mark and what the
    thread is doing, its question, or its state. */
function SimpleCard(props: BotThreadsCardViewProps) {
  const { model, question } = props;
  const own = props.pullRequests[0];
  return (
    <BotThreadsRowFrame
      {...props}
      // No tile until the provider's mark can draw (providers still loading, or one removed).
      end={model === null || model.driver === null ? null : <CardProviderMark model={model} />}
      detail={
        <span
          className={cn(
            "flex min-w-0 gap-1.5 text-sidebar-label text-muted-foreground",
            // Two lines of question: the PR mark stays on the first.
            question === null ? "items-center" : "items-start",
          )}
          data-fork-bot-row-status=""
        >
          {own === undefined ? null : (
            <BotPullRequestMark number={own.number} state={own.state ?? null} />
          )}
          {question === null ? (
            <span className="min-w-0 truncate">
              {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
              {props.statusLine ?? props.status?.label ?? pullRequestWords(own) ?? "Idle"}
            </span>
          ) : (
            <span className="line-clamp-2 min-w-0" data-fork-bot-row-question="">
              {question}
            </span>
          )}
        </span>
      }
    />
  );
}

/** The title line alone, the pull request's mark ahead of the time as the sidebar's compact
    card has it. */
function CompactCard(props: BotThreadsCardViewProps) {
  const own = props.pullRequests[0];
  return (
    <BotThreadsRowFrame
      {...props}
      marks={
        own === undefined ? null : (
          <SidebarV2ThreadCardCompactMarks
            isRemote={false}
            terminalSlot={null}
            prSlot={<BotPullRequestMark number={own.number} state={own.state ?? null} />}
          />
        )
      }
      detail={null}
    />
  );
}

const CHECKS_WORDS = {
  failing: "Checks failing",
  pending: "Checks running",
  passing: "Checks passed",
} as const;

/** An idle card's line for its own pull request: its checks while they run or say something,
    else its state (Open, Merged, …). */
function pullRequestWords(own: BotThreadRowChip | undefined): string | null {
  if (own === undefined) return null;
  return own.checks === null ? (own.state?.label ?? null) : CHECKS_WORDS[own.checks];
}

/** The provider's mark at the card's end; hovered, the model and effort. */
function CardProviderMark(props: { readonly model: ForkThreadModel }) {
  const { model } = props;
  const words = model.effort === null ? model.label : `${model.label} · ${model.effort}`;
  return (
    <SharedTooltipTrigger
      label={words}
      render={
        <span
          role="img"
          aria-label={words}
          // The title's type, so its tile hangs over the title's line box (ComposerShell.css).
          className="flex shrink-0 items-center text-sidebar-title"
          data-fork-bot-row-provider=""
        />
      }
    >
      <ForkThreadProviderMark provider={model} size="xs" />
    </SharedTooltipTrigger>
  );
}

/** The detailed card's lines under the title: its chips and model, then its status line. */
function cardDetail(
  pullRequests: ReadonlyArray<BotThreadRowChip>,
  model: ForkThreadModel | null,
  statusLine: string | null,
): ReactNode {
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
  return statusLine === null ? (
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
  );
}
