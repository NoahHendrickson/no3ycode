/**
 * Threads in a conversation as a light tree — see `.fork/customizations.yaml#fork-thread-launch-cards`.
 * A reply's launches hang off it; a reply a report started opens with that thread's row. Rows read
 * the thread live and open it in a split beside this conversation.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { botThreadRowPullRequests } from "@t3tools/client-runtime/fork-bot-digest-links";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, use } from "react";

import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { cn } from "~/lib/utils";
import { useEnvironmentThreadRefs, useQuietThreadShell } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useUiStateStore } from "~/uiStateStore";

import { useBotPullRequestState } from "../bots/BotPullRequestMark";
import { ROW_CHIP_LIMIT } from "../bots/BotThreadsCompactRow";
import { PullRequestRowChip, pullRequestLookOf } from "../ComposerPullRequestChip";
import { useForkThreadProvider } from "../forkThreadModel";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { resolveSidebarV2CardStatus } from "../sidebarV2CardStatus";
import { SidebarV2StatusMark } from "../SidebarV2StatusIndicator";
import { morphSplitPairs } from "../splitThreads/splitMorph";
import { useSplitPane } from "../splitThreads/splitPaneContext";
import { useSplitThreadStore } from "../splitThreads/splitThreadStore";
import {
  type ForkWorkReport,
  forkWorkReportRequestId,
  forkWorkReportThreadId,
  forkWorkReportThreadIds,
} from "../forkWorkReports";
import { useForkThreadHost } from "./forkThreadHost";
import { ForkThreadReadyToMerge } from "./ForkThreadReadyToMerge";
import { FORK_THREAD_CARD_SURFACE, ForkThreadRequestCard } from "./ForkThreadRequestCard";
import {
  type ForkThreadLaunch,
  threadLaunchActivityLine,
  threadRowLiveState,
} from "./threadLaunch.logic";

/** The hook that ties a row to the reply above it, or, flipped, to the card under it. */
function Hook(props: { readonly arm?: "up" | "down" | undefined }) {
  return props.arm === "down" ? (
    <span
      aria-hidden
      className="mt-2.5 h-2.5 w-2.5 shrink-0 self-center rounded-tl-sm border-t border-l border-muted-foreground/40"
    />
  ) : (
    <span
      aria-hidden
      className="mb-1.5 h-2.5 w-2.5 shrink-0 self-center rounded-bl-sm border-b border-l border-muted-foreground/40"
    />
  );
}

const ROW = "flex min-w-0 max-w-full items-center gap-1.5 text-sm text-muted-foreground";

function PendingLaunchRow(props: { readonly launch: ForkThreadLaunch }) {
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

/** Opens a thread in a split beside the conversation, or goes to it where there is no room. */
export function useOpenThreadBeside(
  hostRef: ScopedThreadRef | null,
  threadRef: ScopedThreadRef,
): () => void {
  const router = useRouter();
  const splitPane = useSplitPane();
  const host = useForkThreadHost();
  return () => {
    // A host with its own place for threads (a sprint, its panel) keeps the column.
    if (host?.openThread(threadRef) === true) return;
    if (
      hostRef !== null &&
      splitPane.canSplit &&
      scopedThreadKey(hostRef) !== scopedThreadKey(threadRef)
    ) {
      morphSplitPairs([hostRef, threadRef], () => {
        useSplitThreadStore.getState().pair(hostRef, threadRef);
      });
      return;
    }
    void router.navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(threadRef),
    });
  };
}

/** A thread as one hooked row: title, its status, its pull requests. */
export function ForkThreadHookRow(props: {
  readonly threadRef: ScopedThreadRef;
  readonly fallbackTitle: string | null;
  /** The conversation the row sits in, which the thread opens beside. */
  readonly hostRef: ScopedThreadRef | null;
  readonly kind: "launch" | "report" | "request";
  /** Down when the row heads a card below it instead of hanging off the reply above. */
  readonly arm?: "up" | "down" | undefined;
}) {
  const { threadRef } = props;
  const openThread = useOpenThreadBeside(props.hostRef, threadRef);
  const openPrLink = useOpenPrLink(threadRef);
  const thread = useQuietThreadShell(threadRef);
  const threadKey = scopedThreadKey(threadRef);
  const localVisit = useUiStateStore((state) => state.threadLastVisitedAtById[threadKey]);
  const cardStatus =
    thread === null
      ? null
      : resolveSidebarV2CardStatus(thread, {
          lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, localVisit),
          wokeAt: null,
        });
  const status = cardStatus?.topStatus ?? null;
  const title = thread?.title ?? props.fallbackTitle ?? "Thread";
  const error =
    status?.label === "Failed" ? threadLaunchActivityLine(thread?.source.lastError) : null;
  const live = threadRowLiveState(thread, cardStatus?.status ?? null);
  // An archived thread takes no message, so it offers no merge; it says it is archived instead.
  const archived = thread !== null && thread.archivedAt !== null;
  const note = archived ? "Archived" : live.activity;
  // A launch row offers its ready PR on the line below, so the row leaves that chip to it.
  const ready = props.kind === "launch" && !archived ? live.ready : null;
  // The panel row's chips (its own PR, then merged ones, capped), so both rows read the same.
  const [own = null, ...merged] = thread === null ? [] : botThreadRowPullRequests(thread);
  const ownLook = useBotPullRequestState(own, threadRef.environmentId);
  const pullRequests = [
    ...(own === null || own.url === ready?.url ? [] : [{ ...own, ...ownLook }]),
    ...merged.map((pr) => ({
      ...pr,
      ...pullRequestLookOf(pr.snapshot),
      title: pr.snapshot?.title,
    })),
  ];
  const hiddenMerged = pullRequests.length - ROW_CHIP_LIMIT;

  const hasCard = ready !== null && thread !== null;
  const row = (
    <div
      className={ROW}
      data-fork-thread-launch-card={props.kind === "launch" ? "started" : props.kind}
    >
      <Hook arm={hasCard ? "down" : props.arm} />
      <button
        type="button"
        className="flex min-w-0 items-center gap-1.5 rounded-sm text-left outline-none hover:text-foreground focus-visible:text-foreground"
        // Not on this machine's list (deleted, or its machine not connected): nothing to open.
        disabled={thread === null}
        onClick={openThread}
      >
        {thread === null ? null : <ThreadProviderMark thread={thread} />}
        <span className="truncate">{title}</span>
        <span className="flex size-4 shrink-0 items-center justify-center">
          <SidebarV2StatusMark status={status} seed={threadKey} idle="dot" celebrate={false} />
        </span>
        {error === null ? null : <span className="min-w-0 truncate text-xs">{error}</span>}
      </button>
      {pullRequests.slice(0, ROW_CHIP_LIMIT).map((pr) => (
        <PullRequestRowChip
          key={pr.url}
          number={pr.number}
          prTitle={pr.title}
          state={pr.state}
          chipState={pr.chipState}
          checks={pr.checks}
          onClick={(event) => openPrLink(event, pr.url)}
          onAuxClick={(event) => openPrLink(event, pr.url)}
        />
      ))}
      {hiddenMerged > 0 ? (
        <span className="shrink-0 text-xs tabular-nums">
          <span aria-hidden>+{hiddenMerged}</span>
          {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
          <span className="sr-only">{`${hiddenMerged} more merged`}</span>
        </span>
      ) : null}
      {note === null ? null : <span className="min-w-0 truncate text-xs">{note}</span>}
    </div>
  );
  if (!hasCard) return row;
  return (
    <div className="flex max-w-full flex-col gap-1">
      {/* Set in from the card's edge, so the arm drops onto the card rather than its corner. */}
      <div className="ps-3">{row}</div>
      <div className={`${FORK_THREAD_CARD_SURFACE} w-fit max-w-xl px-3 py-2.5`}>
        <ForkThreadReadyToMerge thread={thread} link={ready} onOpenThread={openThread} />
      </div>
    </div>
  );
}

/** The provider the thread runs on, ahead of its name. */
function ThreadProviderMark(props: { readonly thread: EnvironmentThreadShell }) {
  return <ForkThreadProviderMark provider={useForkThreadProvider(props.thread)} />;
}

/** The threads one reply's turn started, one hooked row each. */
export function ForkThreadLaunchList(props: {
  readonly launches: ReadonlyArray<{ readonly id: string; readonly launch: ForkThreadLaunch }>;
  readonly className?: string;
}) {
  const ctx = use(TimelineRowCtx);
  return (
    <ul
      className={cn("flex flex-col gap-1 ps-1", props.className)}
      data-fork-thread-launch-cards=""
    >
      {props.launches.map(({ id, launch }) => (
        <li key={id} className="max-w-full">
          {launch.threadId === null ? (
            <PendingLaunchRow launch={launch} />
          ) : (
            <ForkThreadHookRow
              kind="launch"
              threadRef={scopeThreadRef(
                launch.environmentId ?? ctx.activeThreadEnvironmentId,
                launch.threadId,
              )}
              fallbackTitle={launch.title}
              hostRef={ctx.threadRef}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

/** A work report's notice as the row of the thread it came from, heading the reply it started.
    The plain notice shows when its thread is not on this machine's list. */
export function ForkWorkReportRow(props: {
  readonly report: ForkWorkReport;
  readonly fallback: ReactNode;
}) {
  const ctx = use(TimelineRowCtx);
  const host = useForkThreadHost();
  const environmentId = ctx.activeThreadEnvironmentId;
  const { key } = props.report;
  // A report from an older server names its thread only in the key. The machine's thread list
  // changes only when a thread comes or goes, and its id index is built once per list, so a row
  // neither rescans every thread nor wakes on every update.
  const threadIds = forkWorkReportThreadIds(useEnvironmentThreadRefs(environmentId));
  const threadId = props.report.threadId ?? forkWorkReportThreadId(key, threadIds);
  const thread = useQuietThreadShell(
    threadId === null ? null : scopeThreadRef(environmentId, threadId),
  );
  if (thread === null) return props.fallback;
  const request = props.report.requestKind;
  const requestId = forkWorkReportRequestId(key, thread.id);
  const answered =
    request === null || host === null ? null : (
      <host.AnsweredRequest
        thread={thread}
        reportKey={key}
        requestId={requestId}
        hostRef={ctx.threadRef}
        kind={request}
      />
    );
  // A question or approval still open is answered right here; once settled the host draws it.
  // Only a host that answers inline does: a Petal asks above its composer, so its report is the
  // thread's row alone. Inset as a reply's text is, so its hook lines up with the launch rows.
  return (
    <div className="ps-2">
      {request === null || host === null ? (
        <ForkThreadHookRow
          kind="report"
          threadRef={scopeThreadRef(environmentId, thread.id)}
          fallbackTitle={null}
          hostRef={ctx.threadRef}
        />
      ) : requestId !== null && thread.source.pendingRuntimeRequest != null ? (
        // The thread waits on something; the card checks that it is this report's request.
        <ForkThreadRequestCard
          thread={thread}
          hostRef={ctx.threadRef}
          kind={request}
          requestId={requestId}
          settled={answered}
        />
      ) : (
        answered
      )}
    </div>
  );
}
