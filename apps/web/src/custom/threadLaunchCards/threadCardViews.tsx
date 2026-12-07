/**
 * The thread rows and cards of a conversation, as drawn — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Plain props only: the live containers
 * (ForkThreadLaunchCards, ForkThreadReadyToMerge, ForkThreadRequestCard) read the thread and draw
 * these, and Storybook draws them on their own. Imports nothing from those containers.
 */
import type { ComponentProps, MouseEvent, ReactNode } from "react";

import { DiffStatLabel } from "~/components/chat/DiffStatLabel";
import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { ComposerPendingUserInputPanel } from "~/components/chat/ComposerPendingUserInputPanel";

import { type BotThreadRowChip, BotThreadRowChips } from "../bots/BotThreadRowChips";
import type { ForkThreadProvider } from "../forkThreadModel";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  GitMergeIcon,
} from "../icons/lucide-hugeicons";
import { SidebarV2StatusBadge, type SidebarV2TopStatusMark } from "../SidebarV2StatusIndicator";
import type { ForkMergeLineTone } from "@t3tools/client-runtime/fork-merge-cards";
import type { ForkRequestAnswer } from "@t3tools/client-runtime/fork-child-requests";
import type { ForkThreadLaunch } from "@t3tools/client-runtime/fork-thread-launches";

/** Shared inline card surface under a thread row (question, answered request, ready-to-merge). */
export const FORK_THREAD_CARD_SURFACE = "overflow-hidden rounded-xl border border-border";

/** Ruled into sections as the Questions card above the composer is; only the question is filled. */
const QUESTION_RULES =
  "[&_[data-fork-pending-user-input-question]]:bg-card [&_[data-fork-pending-user-input-question]]:border-b [&_[data-fork-pending-user-input-question]]:border-border";
const CARD = `max-w-xl ${FORK_THREAD_CARD_SURFACE} ${QUESTION_RULES}`;

const HOOK_STROKE = { fill: "none", stroke: "currentColor", strokeWidth: 1.25 } as const;

/** The hook that ties a row to the reply above it, or, flipped, to the card under it. */
function Hook(props: { readonly arm?: "up" | "down" | undefined }) {
  // Drawn, not bordered: Chromium rounds a 1.25px border down to 1px. The down arm hangs below the
  // row by a transform, so it can be longer without making the row taller. Each arm is pinned to the
  // row edge it joins, so it still meets the reply above or the card below when larger text grows
  // the row.
  return props.arm === "down" ? (
    <svg
      aria-hidden
      viewBox="0 0 10 16"
      className="h-4 w-2.5 shrink-0 translate-y-1.25 self-end text-muted-foreground/40"
    >
      <path d="M0.625 16V4A3.375 3.375 0 0 1 4 0.625H10" {...HOOK_STROKE} />
    </svg>
  ) : (
    <svg
      aria-hidden
      viewBox="0 0 10 10"
      className="mt-0.75 h-2.5 w-2.5 shrink-0 self-start text-muted-foreground/40"
    >
      <path d="M0.625 0V6A3.375 3.375 0 0 0 4 9.375H10" {...HOOK_STROKE} />
    </svg>
  );
}

// Its line box (--fork-thread-row-leading) holds the row at the row chip's height, growing with
// larger text.
const ROW =
  "flex leading-(--fork-thread-row-leading) min-w-0 max-w-full items-center gap-1.5 text-sm text-muted-foreground";

/** A launch whose thread has no id yet: starting, or it could not start. */
export function PendingLaunchRow(props: { readonly launch: ForkThreadLaunch }) {
  return (
    <div className={ROW} data-fork-thread-launch-card={props.launch.callStatus}>
      <Hook />
      <span className="truncate">{props.launch.title ?? "New thread"}</span>
      <span className="shrink-0 text-xs">
        {props.launch.callStatus === "starting" ? "Starting" : "Could not start"}
      </span>
    </div>
  );
}

/** The provider the thread runs on, ahead of its name, wearing the thread's status; the status
    alone until the provider is known. */
export function ForkThreadRowMark(props: {
  readonly provider: ForkThreadProvider | null;
  readonly status: SidebarV2TopStatusMark | null;
  readonly seed: string;
}) {
  const { provider } = props;
  return (
    <SidebarV2StatusBadge status={{ mark: props.status, seed: props.seed, celebrate: false }}>
      {provider === null || provider.driver === null ? null : (
        <ForkThreadProviderMark provider={provider} size="md" />
      )}
    </SidebarV2StatusBadge>
  );
}

/** A thread as its row or its PR's line draws it. */
export interface ForkThreadRowDisplay {
  readonly mark: ReactNode;
  readonly title: string;
  /** Read to screen readers; null while the thread is idle. */
  readonly statusLabel: string | null;
  readonly error: string | null;
  readonly activity: string | null;
  readonly onOpenPullRequest: (event: MouseEvent<HTMLElement>, url: string) => void;
  readonly onOpenThread: () => void;
}

/** A thread's hooked row: its mark (ForkThreadRowMark), title, PR chips and background work. */
export function ForkThreadHookRowView(
  props: ForkThreadRowDisplay & {
    readonly kind: "started" | "report" | "request";
    readonly arm?: "up" | "down" | undefined;
    readonly chips: ReadonlyArray<BotThreadRowChip>;
  },
) {
  return (
    <div className={ROW} data-fork-thread-launch-card={props.kind}>
      <Hook arm={props.arm} />
      <button
        type="button"
        className="flex min-w-0 items-center gap-1.5 rounded-sm text-left outline-none hover:text-foreground focus-visible:text-foreground"
        onClick={props.onOpenThread}
      >
        {props.mark}
        <span className="truncate">{props.title}</span>
        <span role={props.statusLabel === null ? undefined : "status"} className="sr-only">
          {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
          {props.statusLabel ?? "Idle"}
        </span>
        {props.error === null ? null : (
          <span className="min-w-0 truncate text-xs">{props.error}</span>
        )}
      </button>
      <BotThreadRowChips
        chips={props.chips}
        onOpen={props.onOpenPullRequest}
        className="flex shrink-0 items-center gap-1.5 text-xs"
      />
      {props.activity === null ? null : (
        <span className="min-w-0 truncate text-xs">{props.activity}</span>
      )}
    </div>
  );
}

/** A row over the card it heads, its down arm dropping onto the card. */
export function HookedCard(props: {
  readonly row: ReactNode;
  readonly children: ReactNode;
  /** The card's own hook for styles and tests, e.g. `data-fork-thread-request-card`. */
  readonly [dataAttribute: `data-${string}`]: string | undefined;
}) {
  const { row, children, ...data } = props;
  return (
    <div {...data} className="flex max-w-full flex-col gap-2">
      {/* Set in from the card's edge, so the arm drops onto the card rather than its corner. */}
      <div className="ps-3">{row}</div>
      {children}
    </div>
  );
}

/** Half of a thread's PR line: a row of its own in a narrow card, else part of the one line. */
const LINE_HALF = "contents @max-xl:flex @max-xl:min-w-0 @max-xl:items-center @max-xl:gap-3";

/** A thread's PR on one line: its composer chip, its title, the thread (mark and a slice of its
    title, the whole title and its note on hover), then `end`. In a narrow card the thread and
    `end` move to a second row. Its card is a size container. */
function ThreadPullRequestLine(props: {
  readonly pullRequestChip: ReactNode;
  readonly title: string;
  readonly mark: ReactNode;
  readonly threadTitle: string;
  /** Read to screen readers; null while the thread is idle. */
  readonly statusLabel: string | null;
  /** What the thread is up to: its failure, or its background work. */
  readonly note: string | null;
  /** Null shows the note there instead. */
  readonly end: ReactNode;
  readonly onOpenThread: () => void;
}) {
  return (
    <div className="flex min-h-14 min-w-0 items-center gap-3 px-4 py-3 text-sm @max-xl:flex-col @max-xl:items-stretch">
      <div className={LINE_HALF}>
        <span className="flex shrink-0">{props.pullRequestChip}</span>
        <span className="min-w-0 flex-1 truncate text-foreground">{props.title}</span>
      </div>
      <div className={LINE_HALF}>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className="flex min-w-0 max-w-1/3 items-center gap-1.5 rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground @max-xl:max-w-full @max-xl:flex-1"
                onClick={props.onOpenThread}
              />
            }
          >
            <span className="flex shrink-0">{props.mark}</span>
            <span className="truncate">{props.threadTitle}</span>
            <span role={props.statusLabel === null ? undefined : "status"} className="sr-only">
              {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
              {props.statusLabel ?? "Idle"}
              {props.end !== null && props.note !== null ? `, ${props.note}` : null}
            </span>
          </TooltipTrigger>
          <TooltipPopup>
            {props.note === null ? props.threadTitle : `${props.threadTitle} · ${props.note}`}
          </TooltipPopup>
        </Tooltip>
        {props.end !== null ? (
          <span className="flex shrink-0">{props.end}</span>
        ) : props.note === null ? null : (
          <span className="min-w-0 max-w-40 truncate text-xs text-muted-foreground">
            {props.note}
          </span>
        )}
      </div>
    </div>
  );
}

export type ThreadPullRequestLineProps = Omit<ComponentProps<typeof ThreadPullRequestLine>, "end">;

/** The ready-to-merge card: the PR's line, ending in Merge PR when the card offers it. */
export function ForkThreadReadyToMergeView(
  props: ThreadPullRequestLineProps & { readonly mergeChip: ReactNode },
) {
  const { mergeChip, ...line } = props;
  return (
    <div
      className={cn(FORK_THREAD_CARD_SURFACE, "@container w-full")}
      data-fork-thread-ready-to-merge=""
    >
      <ThreadPullRequestLine {...line} end={mergeChip} />
    </div>
  );
}

/** Merge PR as drawn: once sent it holds on "Sent to thread". */
export function ForkMergeRequestChipView(props: {
  readonly sent: boolean;
  readonly disabled: boolean;
  readonly onClick: () => void;
}) {
  const { sent } = props;
  return (
    <Button
      size="sm"
      data-fork-composer-notice-action="primary"
      disabled={props.disabled || sent}
      onClick={props.onClick}
    >
      {sent ? (
        <CheckIcon aria-hidden className="size-3.5" />
      ) : (
        <GitMergeIcon aria-hidden className="size-3.5" />
      )}
      {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
      {sent ? "Sent to thread" : "Merge PR"}
    </Button>
  );
}

/** A thread's open question: the composer's Questions panel in the inline card surface, or
    ruled the same way but bare inside a card that already has one (`inStack`). */
export function ForkThreadQuestionCardView(
  props: ComponentProps<typeof ComposerPendingUserInputPanel> & {
    readonly inStack?: boolean | undefined;
  },
) {
  const { inStack, ...panel } = props;
  return (
    <div className={inStack === true ? QUESTION_RULES : CARD}>
      <ComposerPendingUserInputPanel {...panel} />
    </div>
  );
}

/** A thread's open approval: the composer's approval notice, at the card's width. */
export function ForkThreadApprovalCardView(props: { readonly children: ReactNode }) {
  return <div className="max-w-xl">{props.children}</div>;
}

/** A settled request whose answers the host kept: each question, then its answer. */
export function ForkAnsweredRequestCardView(props: {
  readonly answers: ReadonlyArray<ForkRequestAnswer>;
}) {
  return (
    <div className={`${CARD} divide-y divide-border`} data-fork-thread-request-answered="">
      {props.answers.map((entry) => (
        <div key={entry.question} className="flex flex-col gap-1.5 px-4 py-3 text-sm">
          <p className="text-muted-foreground wrap-anywhere">{entry.question}</p>
          <p className="flex items-center gap-2 text-foreground">
            <CheckIcon className="size-3.5 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{entry.answer}</span>
          </p>
        </div>
      ))}
    </div>
  );
}

/** A third choice under the question's options, sent with Submit like them. */
export function ForkThreadTypedAnswer(props: {
  readonly disabled: boolean;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit: () => void;
}) {
  return (
    <div className="px-2 pt-1">
      <input
        type="text"
        aria-label="Your own answer"
        className="h-10 w-full rounded-lg border border-border/60 bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground/70 focus-visible:border-ring disabled:opacity-64 dark:bg-input/32"
        placeholder="Or type your own answer"
        disabled={props.disabled}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        onKeyDown={(event) => {
          // Enter while an IME composes picks a candidate, not the answer.
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          props.onSubmit();
        }}
        data-testid="fork-thread-request-typed-answer"
      />
    </div>
  );
}

/** The question card's Open thread, at the end of its actions. */
export function ForkThreadOpenButton(props: { readonly onClick: () => void }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      className="ms-auto"
      data-fork-composer-notice-action="secondary"
      onClick={props.onClick}
    >
      Open thread
    </Button>
  );
}

const MERGE_STAGE_TONE: Record<ForkMergeLineTone, string> = {
  done: "text-muted-foreground",
  now: "text-foreground",
  later: "text-muted-foreground",
  failed: "text-destructive",
};

/** One PR of a merge card: its thread's mark, its chip, its thread's title, and where it stands. */
export function ForkMergeCardLineView(props: {
  readonly mark: ReactNode;
  readonly chip: ReactNode;
  readonly title: string;
  readonly stage: string;
  /** A ready line's Merge, in place of its stage. */
  readonly action?: ReactNode;
  readonly tone: ForkMergeLineTone;
  readonly onOpenThread: () => void;
  /** Muted words before the action, e.g. how long it has waited. */
  readonly note?: string | undefined;
  /** A "needs you" line: shorter, and its chip after the title so every thread's mark lines up. */
  readonly stacked?: boolean | undefined;
}) {
  const stacked = props.stacked === true;
  return (
    <li
      className={cn(
        "flex min-w-0 items-center border-t border-border px-4 text-sm first:border-t-0",
        stacked ? "min-h-11 gap-2 py-1" : "min-h-14 gap-3 py-3",
      )}
      data-fork-merge-card-line={props.tone}
    >
      {stacked ? null : props.chip}
      <button
        type="button"
        className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-sm text-left outline-none hover:text-foreground focus-visible:text-foreground ${props.tone === "done" ? "text-muted-foreground" : ""}`}
        onClick={props.onOpenThread}
      >
        {props.mark}
        <span className="truncate">{props.title}</span>
      </button>
      {stacked ? props.chip : null}
      {props.note === undefined ? null : (
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{props.note}</span>
      )}
      {props.action != null ? (
        <span className="flex shrink-0">{props.action}</span>
      ) : (
        <span className={`shrink-0 text-xs ${MERGE_STAGE_TONE[props.tone]}`}>{props.stage}</span>
      )}
    </li>
  );
}

/** Several PRs that merge together, as one card: a header saying what is happening, with its
    count or action on the right, over a line per PR in merge order. A finished queue folds to its
    header, which opens it again. */
export function ForkMergeCardView(props: {
  /** A finished queue is "merged" once all its PRs merged, "done" when one closed instead. */
  readonly kind: "queue" | "ready" | "merged" | "done" | "needs-you";
  readonly title: string;
  readonly aside: ReactNode;
  /** Null while folded. */
  readonly lines: ReactNode;
  /** A finished queue's header opens and folds its lines. */
  readonly onToggle?: (() => void) | undefined;
}) {
  const folded = props.lines === null;
  const header =
    props.onToggle === undefined ? (
      <div
        className={cn(
          "flex min-w-0 items-center gap-2 px-4 text-sm",
          props.kind === "needs-you" ? "py-2" : "min-h-14 py-3",
        )}
      >
        <span className="min-w-0 truncate">{props.title}</span>
        <span className="ms-auto flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
          {props.aside}
        </span>
      </div>
    ) : (
      <button
        type="button"
        aria-expanded={!folded}
        className="flex min-h-14 w-full min-w-0 items-center gap-2 px-4 py-3 text-left text-sm outline-none hover:bg-accent/40 focus-visible:bg-accent/40"
        onClick={props.onToggle}
      >
        {props.kind === "merged" ? (
          <PullRequestGlyph.merged
            aria-hidden
            className="size-3.5 shrink-0 text-(--fork-pr-merged-ink)"
          />
        ) : (
          <CheckIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="min-w-0 truncate">{props.title}</span>
        <span className="ms-auto flex shrink-0 items-center text-muted-foreground">
          {folded ? (
            <ChevronRightIcon aria-hidden className="size-3.5" />
          ) : (
            <ChevronDownIcon aria-hidden className="size-3.5" />
          )}
        </span>
      </button>
    );
  return (
    <div
      className={`${FORK_THREAD_CARD_SURFACE} w-full max-w-xl`}
      data-fork-merge-card={props.kind}
    >
      {header}
      {folded ? null : <ul className="border-t border-border">{props.lines}</ul>}
    </div>
  );
}

/** A ready group's Merge all: sends each thread its turn, then holds on "Sent to threads". */
export function ForkMergeAllChipView(props: {
  readonly sent: boolean;
  readonly disabled: boolean;
  readonly onClick: () => void;
}) {
  const { sent } = props;
  return (
    <Button
      size="sm"
      data-fork-composer-notice-action="primary"
      disabled={props.disabled || sent}
      onClick={props.onClick}
    >
      {sent ? (
        <CheckIcon aria-hidden className="size-3.5" />
      ) : (
        <GitMergeIcon aria-hidden className="size-3.5" />
      )}
      {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
      {sent ? "Sent to threads" : "Merge all in order"}
    </Button>
  );
}

/** A "needs you" line's caret, which opens the request's card under the line and folds it again
    (owner, 2026-12-06: "just the caret icon on the right"). */
export function ForkNeedsYouToggleView(props: {
  readonly request: "question" | "approval";
  readonly open: boolean;
  readonly onClick: () => void;
}) {
  const Caret = props.open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <button
      type="button"
      // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
      aria-label={props.request === "question" ? "Answer" : "Review"}
      aria-expanded={props.open}
      // The size of the question's own Dismiss, so the two line up.
      className="flex size-7 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-accent/40 hover:text-foreground focus-visible:bg-accent/40 focus-visible:text-foreground"
      onClick={props.onClick}
    >
      <Caret aria-hidden className="size-4" />
    </button>
  );
}

/** The open question or approval under its "needs you" line: an approval keeps the composer's
    notice, set in from the card's edge; a question fills the line's width, ruled as its card is. */
export function ForkNeedsYouRequestView(props: {
  readonly request: "question" | "approval";
  readonly children: ReactNode;
}) {
  return (
    <li
      // Empty while the thread's request loads.
      className={cn(
        "empty:hidden",
        props.request === "question"
          ? "border-t border-border"
          : // The approval is a composer notice; here it continues its line, so it drops the card it draws over the
            // composer and sits its shield under the line's mark.
            "ps-2 pb-2 [&_[data-composer-banner-surface]]:before:hidden [&_[data-composer-banner-surface]]:after:hidden [&_[data-slot=composer-banner-attachment]]:m-0 [&_[data-slot=composer-banner-attachment]]:w-full",
      )}
      data-fork-needs-you-request={props.request}
    >
      {props.children}
    </li>
  );
}

/** Merged PRs under a reply, as one strip: a line each, ruled apart. */
export function ForkMergeStripView(props: { readonly children: ReactNode }) {
  return (
    <ul
      className={cn(FORK_THREAD_CARD_SURFACE, "@container w-full divide-y divide-border")}
      data-fork-merge-strip=""
    >
      {props.children}
    </ul>
  );
}

/** One merged PR: the ready-to-merge card's line, ending in the diff, or in the thread's note. */
export function ForkMergeStripLineView(
  props: ThreadPullRequestLineProps & {
    readonly additions: number | null;
    readonly deletions: number | null;
  },
) {
  const { additions, deletions, ...line } = props;
  const hasDiff = additions !== null && deletions !== null && (additions !== 0 || deletions !== 0);
  return (
    <li>
      <ThreadPullRequestLine
        {...line}
        end={
          line.note === null && hasDiff ? (
            <DiffStatLabel
              additions={additions}
              deletions={deletions}
              layout="inline"
              className="text-xs"
            />
          ) : null
        }
      />
    </li>
  );
}
