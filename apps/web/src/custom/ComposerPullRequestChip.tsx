import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { PullRequestChecksState } from "@t3tools/contracts/pullRequest";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type {
  ThreadPullRequestLink,
  ThreadPullRequestSnapshot,
} from "@t3tools/contracts/threadPullRequest";
import type { ComponentProps, MouseEvent } from "react";

import { ComposerControl } from "~/components/chat/ComposerControl";
import {
  ThreadPullRequestBadgeControl,
  resolveDisplayedThreadPr,
  useThreadDisplayedPullRequest,
} from "~/components/ThreadStatusIndicators";
import {
  PullRequestGlyph,
  type PullRequestStatePresentation,
} from "~/components/pullRequest/pullRequestIcons";
import {
  pullRequestChecksStatePresentation,
  resolvePullRequestState,
} from "~/components/pullRequest/pullRequestPresentation";
import { usePullRequestActionRunner } from "~/components/pullRequest/usePullRequestActions";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { cn } from "~/lib/utils";
import { useQuietThreadShell } from "~/state/entities";
import { useEnvironmentQuery } from "~/state/query";
import { useRightPanelStore } from "~/rightPanelStore";
import { useBranchPullRequestLinkedElsewhere } from "~/state/threads";
import { vcsEnvironment } from "~/state/vcs";

import { BanIcon, GitMergeIcon } from "./icons/lucide-hugeicons";
import { PullRequestChecksDot } from "./SidebarV2StatusIndicator";
import {
  type PullRequestChipState,
  pullRequestChipStateOf,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import {
  pullRequestChecksOf,
  resolvePullRequestChipChecks,
  resolvePullRequestChipState,
} from "./composerPullRequestChip.logic";
import { type ThreadAutoMerge, useThreadAutoMerge } from "./threadAutoMerge";

// The chip's look lives with the composer's; a bot panel row draws the chip without a composer.
import "./ComposerShell.css";

/** The thread's PR as a chip above the composer (fork-composer-shell), resolved the way
 * BranchToolbarBranchSelector resolved it in the context row. Renders nothing without a PR. An
 * "Auto-merge" chip follows while the host is set to merge the PR on its own. */
export function ComposerPullRequestChip(props: {
  readonly threadRef: ScopedThreadRef;
  readonly branch: string | null;
  /** ChatView's git-status cwd, so this reads its subscription. */
  readonly cwd: string | null;
}) {
  const { threadRef } = props;
  const thread = useQuietThreadShell(threadRef);
  // The full status, not ChatView's trimmed one: it names the host, which words "PR" or "MR".
  const status = useEnvironmentQuery(
    props.cwd === null
      ? null
      : vcsEnvironment.status({
          environmentId: threadRef.environmentId,
          input: { cwd: props.cwd },
        }),
  );
  const detectedBranchPr = resolveDisplayedThreadPr({
    threadBranch: props.branch,
    gitStatus: status.data,
    pullRequests: thread?.pullRequests,
  });
  const linkedElsewhere = useBranchPullRequestLinkedElsewhere(
    threadRef.environmentId,
    thread,
    detectedBranchPr,
  );
  const branchPr = linkedElsewhere ? null : detectedBranchPr;
  const pr = useThreadDisplayedPullRequest(
    threadRef.environmentId,
    thread,
    branchPr,
    status.data?.sourceControlProvider,
  );
  const openPrLink = useOpenPrLink(threadRef);
  const prUrl = pr.url;
  const autoMerge = useThreadAutoMerge(threadRef.environmentId, thread?.projectId, pr.currentLink);
  return (
    <>
      <ThreadPullRequestChip
        pr={pr}
        environmentId={threadRef.environmentId}
        projectId={thread?.projectId ?? null}
        pullRequests={thread?.pullRequests ?? []}
        onOpenList={() => useRightPanelStore.getState().open(threadRef, "pull-requests")}
        onOpenPullRequest={(event, targetUrl) => {
          const url = targetUrl ?? prUrl;
          if (url) openPrLink(event, url);
        }}
      />
      {autoMerge !== null && autoMerge !== "unknown" ? (
        <ComposerAutoMergeChip
          environmentId={threadRef.environmentId}
          autoMerge={autoMerge}
          onOpen={openPrLink}
        />
      ) : null}
    </>
  );
}

/** The thread's PR as the composer's chip: the shared badge, filled by the PR's state, with an
 * open PR's CI pill. A conversation's thread row draws it too (fork-thread-launch-cards). */
export function ThreadPullRequestChip(props: {
  readonly pr: ReturnType<typeof useThreadDisplayedPullRequest>;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly pullRequests: ReadonlyArray<ThreadPullRequestLink>;
  readonly onOpenList: () => void;
  readonly onOpenPullRequest: (event: MouseEvent<HTMLElement>, url?: string) => void;
}) {
  const { pr } = props;
  return (
    <ThreadPullRequestBadgeControl
      render={
        <PullRequestChipControl
          checks={resolvePullRequestChipChecks({
            badge: pr.badge,
            snapshot: pr.currentLink?.snapshot,
          })}
          size="xs"
          data-fork-composer-status-chip="pull-request"
          data-fork-pr-chip
          data-pr-state={resolvePullRequestChipState({
            badge: pr.badge,
            pr: pr.pr,
            pullRequests: props.pullRequests,
          })}
        />
      }
      badge={pr.badge}
      environmentId={props.environmentId}
      projectId={props.projectId}
      pullRequests={props.pullRequests}
      number={pr.number}
      url={pr.url}
      status={pr.status}
      onOpenList={props.onOpenList}
      onOpenPullRequest={props.onOpenPullRequest}
    />
  );
}

/** The PR chip's control: the shared badge's glyph and number, then an open PR's CI as a small
 * pill inside the chip, a dot and "CI". The badge's aria-label names the control and hides its
 * content, so the checks' state joins that label. */
export function PullRequestChipControl({
  checks,
  children,
  ...props
}: ComponentProps<typeof ComposerControl> & {
  readonly checks: PullRequestChecksState | null;
}) {
  return (
    <ComposerControl
      {...props}
      aria-label={
        checks === null
          ? props["aria-label"]
          : [props["aria-label"], pullRequestChecksStatePresentation(checks).label]
              .filter(Boolean)
              .join(", ")
      }
    >
      {children}
      {checks === null ? null : (
        <span data-fork-pr-chip-ci={checks}>
          <PullRequestChecksDot state={checks} />
          CI
        </span>
      )}
    </ComposerControl>
  );
}

/** What a pull request's mark and row chip show, from what is known of it; nothing known reads
    neutral. */
export function pullRequestLookOf(
  pr: Pick<
    ThreadPullRequestSnapshot,
    "state" | "isDraft" | "checksState" | "autoMergeEnabled"
  > | null,
  watchingUntilMerge = false,
): {
  readonly state: PullRequestStatePresentation | null;
  readonly chipState: PullRequestChipState | undefined;
  readonly checks: PullRequestChecksState | null;
} {
  if (pr === null) return { state: null, chipState: undefined, checks: null };
  return {
    state: resolvePullRequestState({ ...pr, watchingUntilMerge }),
    chipState: pullRequestChipStateOf(pr),
    checks: pullRequestChecksOf(pr),
  };
}

/** A pull request as a thread row shows it: bot panels (fork-sprints, fork-coordinator-threads)
    and inline transcript thread rows (fork-thread-launch-cards). */
export type PullRequestRowChipProps = Omit<
  ComponentProps<typeof ComposerControl>,
  "size" | "children"
> & {
  readonly number: number;
  readonly state: PullRequestStatePresentation | null;
  /** What the chip fills by (client-runtime forkThreadRowLiveState pullRequestChipStateOf). */
  readonly chipState: PullRequestChipState | undefined;
  readonly checks: PullRequestChecksState | null;
  /** Optional PR title read for screen readers alongside the chip's state and number. */
  readonly prTitle?: string | null | undefined;
  /** "row" (ComposerShell.css: smaller and deeper), or the composer's own look. */
  readonly variant?: "row" | "composer";
};

/** The composer's PR chip on a row. Pass `render={<span />}` when drawn inside a row's button; omit it for an interactive chip button. */
export function PullRequestRowChip({
  number,
  state,
  chipState,
  checks,
  prTitle,
  variant = "row",
  className,
  ...props
}: PullRequestRowChipProps) {
  const Icon = state?.Icon ?? PullRequestGlyph.pullRequest;
  return (
    <ComposerControl
      {...props}
      // 22px row chips sit in tightly stacked lists; drop ComposerControl's 44px touch halo so
      // coarse taps don't spill onto adjacent rows.
      className={cn("pointer-coarse:after:hidden", className)}
      size="xs"
      data-fork-composer-status-chip="pull-request"
      data-fork-pr-chip
      data-fork-pr-chip-variant={variant === "row" ? "row" : undefined}
      data-pr-state={chipState}
    >
      <span className={cn("contents font-normal text-xs tabular-nums", state?.toneClassName)}>
        <span className="sr-only">
          {state === null ? "Pull request" : `${state.label} pull request`}
        </span>
        <Icon aria-hidden className="shrink-0" />
        <span>{number}</span>
        {prTitle ? <span className="sr-only">{`: ${prTitle}`}</span> : null}
      </span>
      {checks === null ? null : (
        <span data-fork-pr-chip-ci={checks}>
          <PullRequestChecksDot state={checks} />
          <span className="sr-only">{pullRequestChecksStatePresentation(checks).label}</span>
          <span aria-hidden>CI</span>
        </span>
      )}
    </ComposerControl>
  );
}

/** Auto-merge armed on the thread's PR: the label opens the PR, the ban button turns auto-merge off. */
function ComposerAutoMergeChip(props: {
  readonly environmentId: EnvironmentId;
  readonly autoMerge: ThreadAutoMerge;
  readonly onOpen: (event: MouseEvent<HTMLElement>, url: string) => void;
}) {
  const { reference, url, terminology, canDisable } = props.autoMerge;
  const { actionPending, perform } = usePullRequestActionRunner({
    environmentId: props.environmentId,
    reference,
    terminology,
  });
  return (
    <span data-fork-composer-status-chip="auto-merge" className="inline-flex min-w-0 items-center">
      <ComposerControl
        size="xs"
        data-fork-status-chip-main=""
        {...(canDisable ? {} : { "data-fork-status-chip-solo": "" })}
        // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
        title="Auto-merge is on: the host merges it once it's ready"
        onClick={(event) => props.onOpen(event, url)}
        // Middle-click opens it in the browser, as on the PR chip; right-click is the menu's.
        onAuxClick={(event) => {
          if (event.button === 1) props.onOpen(event, url);
        }}
      >
        <GitMergeIcon aria-hidden />
        {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
        Auto-merge
      </ComposerControl>
      {canDisable ? (
        <ComposerControl
          size="xs"
          data-fork-status-chip-stop=""
          // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
          aria-label="Turn off auto-merge"
          // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
          title="Turn off auto-merge"
          disabled={actionPending}
          onClick={() => void perform("disable-auto-merge")}
        >
          <BanIcon aria-hidden />
        </ComposerControl>
      ) : null}
    </span>
  );
}
