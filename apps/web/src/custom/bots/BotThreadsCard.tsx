/** Project Threads cards (fork-sprints). */
import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { forkThinkingWord } from "@t3tools/shared/forkThinkingWords";
import { isPullRequestWatchTask } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import type { ComponentProps, ReactNode } from "react";

import { backgroundWork } from "@t3tools/client-runtime/fork-background-work";
import { useProject } from "~/state/entities";
import { type ForkThreadModel, useForkThreadModel } from "../forkThreadModel";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { SidebarV2ThreadCardCompactMarks } from "../SidebarV2ThreadCardCompactMarks";
import { ThreadCardProjectModel } from "../SidebarV2ThreadCardSubtitle";
import { ThreadMachineLabel, useThreadMachine } from "../ThreadMachine";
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
  const machine = useThreadMachine(thread.environmentId);
  const model = useForkThreadModel(thread);
  const project = useProject(
    layout === "simple" ? scopeProjectRef(thread.environmentId, thread.projectId) : null,
  );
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
      machine={machine}
      model={model}
      folder={project?.title ?? null}
      statusLine={statusLine}
      question={question}
      layout={layout}
      trailing={<BotThreadRowTrailing thread={thread} time={rowProps.time} />}
    />
  );
}

type BotThreadsCardViewProps = Omit<
  ComponentProps<typeof BotThreadsRowFrame>,
  "detail" | "arm" | "marks"
> & {
  readonly machine?: ComponentProps<typeof ThreadMachineLabel>["machine"];
  /** Its own pull request, then its other merged ones, newest first. */
  readonly pullRequests: ReadonlyArray<BotThreadRowChip>;
  readonly model: ForkThreadModel | null;
  /** Its project's folder name, which a simple card with nothing else to say shows. */
  readonly folder: string | null;
  /** What the thread is doing; null shows its state (simple), or no third line (detailed). */
  readonly statusLine: string | null;
  /** A simple card that needs input: its open question in place of the status. */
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
          marks={<ThreadMachineLabel tooltip mode="fit" machine={props.machine ?? null} />}
          arm={props.statusLine !== null}
          detail={cardDetail(props.pullRequests, props.model, props.statusLine)}
        />
      );
    case "compact":
      return <CompactCard {...props} />;
  }
}

function SimpleCard(props: BotThreadsCardViewProps) {
  const own = props.pullRequests[0];
  const words =
    props.question ??
    props.statusLine ??
    statusWords(props.status) ??
    (own?.checks == null ? null : CHECKS_WORDS[own.checks]) ??
    props.folder;
  const modelLabel = props.model?.label ?? null;
  return (
    <BotThreadsRowFrame
      {...props}
      detail={
        props.machine || own || modelLabel || words ? (
          <span
            className="flex min-w-0 items-center gap-2 text-sidebar-label text-muted-foreground"
            data-fork-bot-row-status=""
          >
            <ThreadMachineLabel tooltip mode="icon" machine={props.machine ?? null} />
            {own && <BotPullRequestMark number={own.number} state={own.state ?? null} />}
            <ThreadCardProjectModel
              projectTitle={null}
              projectTitleHidden={false}
              modelLabel={modelLabel}
            />
            {modelLabel && words ? <span aria-hidden>·</span> : null}
            {words ? (
              <span
                className="min-w-0 flex-1 truncate"
                data-fork-bot-row-question={props.question ? "" : undefined}
              >
                {words}
              </span>
            ) : null}
          </span>
        ) : null
      }
    />
  );
}

/** A status worth its words. Done, like Idle and a PR's state, repeats what the dot, the PR's
    mark or the section already says, so it says nothing (owner, 2026-12-05). */
function statusWords(status: BotThreadsCardViewProps["status"]): string | null {
  if (status == null || (status.mark === "dot" && status.tone === "done")) return null;
  return status.label;
}

/** The title line alone, the pull request's mark ahead of the time as the sidebar's compact
    card has it. */
function CompactCard(props: BotThreadsCardViewProps) {
  const own = props.pullRequests[0];
  return (
    <BotThreadsRowFrame
      {...props}
      marks={
        <>
          <ThreadMachineLabel tooltip mode="fit" machine={props.machine ?? null} />
          {own && (
            <SidebarV2ThreadCardCompactMarks
              isRemote={false}
              terminalSlot={null}
              prSlot={<BotPullRequestMark number={own.number} state={own.state ?? null} />}
            />
          )}
        </>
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
