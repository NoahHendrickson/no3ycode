/**
 * Threads in a conversation as a light tree — see `.fork/customizations.yaml#fork-thread-launch-cards`.
 * A reply's thread rows (its launches and finished reports) hang off it above its actions. Rows read
 * the thread live and open it in a split beside this conversation.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, use } from "react";

import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { cn } from "~/lib/utils";
import { useEnvironmentThreadRefs, useQuietThreadShell } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useUiStateStore } from "~/uiStateStore";

import { useBotThreadRowChips } from "../bots/BotThreadRowChips";
import { useForkThreadProvider } from "../forkThreadModel";
import { resolveSidebarV2CardStatus } from "../sidebarV2CardStatus";
import type { SidebarV2TopStatusMark } from "../SidebarV2StatusIndicator";
import { morphSplitPairs } from "../splitThreads/splitMorph";
import { useSplitPane } from "../splitThreads/splitPaneContext";
import { useSplitThreadStore } from "../splitThreads/splitThreadStore";
import {
  type ForkWorkReport,
  forkWorkReportRequestId,
  forkWorkReportThreadId,
  forkWorkReportThreadIds,
} from "@t3tools/client-runtime/fork-work-reports";
import { ForkLaunchedThreadIdsContext, useForkThreadHost } from "./forkThreadHost";
import { ForkMergeCard } from "./ForkMergeCard";
import { substituteMergeCards, useForkMergeCards } from "./forkMergeCards";
import { ForkThreadReadyToMerge } from "./ForkThreadReadyToMerge";
import { ForkThreadRequestCard } from "./ForkThreadRequestCard";
import { readyCardsShown } from "./mergeRequests";
import {
  readyCardLink,
  threadRowLiveState,
  threadRowTurnOf,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import {
  type ForkThreadLaunch,
  threadLaunchActivityLine,
} from "@t3tools/client-runtime/fork-thread-launches";
import { type ForkThreadRow, launchThreadRef } from "./threadLaunch.logic";
import {
  ForkThreadCardHead,
  ForkThreadHookRowView,
  ForkThreadRowMark,
  PendingLaunchRow,
} from "./threadCardViews";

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

/** A thread as one hooked row: its provider mark wearing its status, title, its pull requests. A
    launch whose PR is ready draws as the ready-to-merge card instead, headed by the thread. */
export function ForkThreadHookRow(props: {
  readonly threadRef: ScopedThreadRef;
  readonly fallbackTitle: string | null;
  /** The conversation the row sits in, which the thread opens beside. */
  readonly hostRef: ScopedThreadRef | null;
  readonly kind: "launch" | "report" | "request";
  /** Down when the row heads a card below it instead of hanging off the reply above. */
  readonly arm?: "up" | "down" | undefined;
  /** The reply's text links the thread, so the link stands for it and only a card draws here. */
  readonly linked?: boolean | undefined;
  /** Drawn as an item of a reply's row list. */
  readonly listItem?: boolean | undefined;
}) {
  const { threadRef } = props;
  const openThread = useOpenThreadBeside(props.hostRef, threadRef);
  const openPrLink = useOpenPrLink(threadRef);
  const thread = useQuietThreadShell(threadRef);
  const threadKey = scopedThreadKey(threadRef);
  const cardStatus = useForkThreadRowStatus(thread, threadKey);
  const status = cardStatus?.topStatus ?? null;
  const title = thread?.title ?? props.fallbackTitle ?? "Thread";
  const error =
    status?.label === "Failed" ? threadLaunchActivityLine(thread?.source.lastError) : null;
  const live = threadRowLiveState(thread, threadRowTurnOf(cardStatus?.status ?? null));
  const { activity } = live;
  // A launch row offers its ready PR on the line below, so the row leaves that chip to it.
  const ready = props.kind === "launch" ? readyCardLink(live, readyCardsShown) : null;
  // The panel row's chips. The card's PR is the thread's current link, so its own, the first chip.
  const chips = useBotThreadRowChips(thread, threadRef.environmentId);

  const mark =
    thread === null ? (
      <ForkThreadRowMark provider={null} status={status} seed={threadKey} />
    ) : (
      <ThreadMark thread={thread} status={status} seed={threadKey} />
    );
  if (ready !== null && thread !== null) {
    const card = (
      <ForkThreadReadyToMerge
        thread={thread}
        link={ready}
        ready={live.ready !== null}
        onOpenThread={openThread}
        head={
          <ForkThreadCardHead
            mark={mark}
            title={title}
            statusLabel={status?.label ?? null}
            chips={chips.slice(1)}
            onOpenPullRequest={openPrLink}
            onOpenThread={openThread}
          />
        }
      />
    );
    // Stays 4px (pb-0.75 + the list's gap-px) above the next row in a reply's row list.
    return props.listItem === true ? <li className="max-w-full not-last:pb-0.75">{card}</li> : card;
  }
  if (props.linked === true) return null;
  const row = (
    <ForkThreadHookRowView
      kind={props.kind === "launch" ? "started" : props.kind}
      arm={props.arm}
      mark={mark}
      title={title}
      statusLabel={status?.label ?? null}
      error={error}
      chips={chips}
      onOpenPullRequest={openPrLink}
      activity={activity}
      onOpenThread={openThread}
    />
  );
  return props.listItem === true ? <li className="max-w-full">{row}</li> : row;
}

/** A thread row's status, read as the sidebar card reads it, with this device's last visit. */
export function useForkThreadRowStatus(thread: EnvironmentThreadShell | null, threadKey: string) {
  const localVisit = useUiStateStore((state) => state.threadLastVisitedAtById[threadKey]);
  return thread === null
    ? null
    : resolveSidebarV2CardStatus(thread, {
        lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, localVisit),
        wokeAt: null,
      });
}

/** The provider the thread runs on, ahead of its name, wearing the thread's status; the status
    alone until the provider is known. */
export function ThreadMark(props: {
  readonly thread: EnvironmentThreadShell;
  readonly status: SidebarV2TopStatusMark | null;
  readonly seed: string;
}) {
  return (
    <ForkThreadRowMark
      provider={useForkThreadProvider(props.thread)}
      status={props.status}
      seed={props.seed}
    />
  );
}

/** A reply's thread rows (or a turn's launches with no reply), one hooked row each. A thread the
    reply's text links draws no row there; only its ready-to-merge card. */
export function ForkThreadRowList(props: {
  readonly rows: ReadonlyArray<ForkThreadRow>;
  /** The threads the reply's text links (linkedThreadIds). */
  readonly linkedThreadIds?: ReadonlySet<ThreadId> | undefined;
  readonly className?: string;
}) {
  const ctx = use(TimelineRowCtx);
  // A thread in a merge card draws no row; the card stands in for them all under the latest
  // reply that holds one of their rows.
  const shown = substituteMergeCards(
    props.rows,
    useForkMergeCards(ctx.forkMergeCardPlacesKey),
    ctx.activeThreadEnvironmentId,
  );
  if (shown.length === 0) return null;
  return (
    // Empty when every thread is linked in the text and none has a card; then it takes no room.
    <ul
      className={cn("flex flex-col gap-px ps-1 empty:hidden", props.className)}
      data-fork-thread-launch-cards=""
    >
      {shown.map(({ row, card }) =>
        card !== null ? (
          <li key={row.id} className="max-w-full">
            <ForkMergeCard card={card} hostRef={ctx.threadRef} />
          </li>
        ) : row.kind === "report" ? (
          <ReportThreadRow
            key={row.id}
            report={row.report}
            label={row.label}
            linkedThreadIds={props.linkedThreadIds}
          />
        ) : (
          <LaunchThreadRow
            key={row.id}
            launch={row.launch}
            linkedThreadIds={props.linkedThreadIds}
          />
        ),
      )}
    </ul>
  );
}

/** A launch's thread row; a placeholder while the launch is pending. */
function LaunchThreadRow(props: {
  readonly launch: ForkThreadLaunch;
  readonly linkedThreadIds: ReadonlySet<ThreadId> | undefined;
}) {
  const ctx = use(TimelineRowCtx);
  const threadRef = launchThreadRef(props.launch, ctx.activeThreadEnvironmentId);
  if (threadRef === null) {
    return (
      <li className="max-w-full">
        <PendingLaunchRow launch={props.launch} />
      </li>
    );
  }
  return (
    <ForkThreadHookRow
      kind="launch"
      threadRef={threadRef}
      fallbackTitle={props.launch.title}
      hostRef={ctx.threadRef}
      linked={props.linkedThreadIds?.has(threadRef.threadId)}
      listItem
    />
  );
}

/** The thread a work report came from, on this conversation's machine. */
function useForkWorkReportThread(report: ForkWorkReport) {
  const environmentId = use(TimelineRowCtx).activeThreadEnvironmentId;
  // A report from an older server names its thread only in the key. The machine's thread list
  // changes only when a thread comes or goes, and its id index is built once per list, so a row
  // neither rescans every thread nor wakes on every update.
  const threadIds = forkWorkReportThreadIds(useEnvironmentThreadRefs(environmentId));
  const threadId = report.threadId ?? forkWorkReportThreadId(report.key, threadIds);
  const thread = useQuietThreadShell(
    threadId === null ? null : scopeThreadRef(environmentId, threadId),
  );
  return { thread, threadId, environmentId };
}

/** A finished report's thread row inside a reply; its notice when the thread is not listed. */
function ReportThreadRow(props: {
  readonly report: ForkWorkReport;
  readonly label: string;
  readonly linkedThreadIds: ReadonlySet<ThreadId> | undefined;
}) {
  const ctx = use(TimelineRowCtx);
  const { thread, environmentId } = useForkWorkReportThread(props.report);
  if (thread === null) {
    return (
      <li className="max-w-full">
        <span className="text-sm text-muted-foreground">{props.label}</span>
      </li>
    );
  }
  return (
    <ForkThreadHookRow
      kind="report"
      threadRef={scopeThreadRef(environmentId, thread.id)}
      fallbackTitle={null}
      hostRef={ctx.threadRef}
      linked={props.linkedThreadIds?.has(thread.id)}
      listItem
    />
  );
}

/** A work report's notice where its reply does not carry it: its thread's row, or the card of
    the question or approval it waits on. The plain notice shows when its thread is not on this
    machine's list. */
export function ForkWorkReportRow(props: {
  readonly report: ForkWorkReport;
  readonly fallback: ReactNode;
}) {
  const ctx = use(TimelineRowCtx);
  const host = useForkThreadHost();
  const { key } = props.report;
  const { thread, threadId, environmentId } = useForkWorkReportThread(props.report);
  const launched = use(ForkLaunchedThreadIdsContext);
  const launchedHere = threadId !== null && launched.has(threadId);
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
        fallback={
          launchedHere ? null : (
            <ForkThreadHookRow
              kind="report"
              threadRef={scopeThreadRef(environmentId, thread.id)}
              fallbackTitle={null}
              hostRef={ctx.threadRef}
            />
          )
        }
      />
    );
  // A question or approval still open is answered right here; once settled the host draws it.
  // Only a host that answers inline does; elsewhere its report is the thread's row alone. Inset
  // as a reply's text is, so its hook lines up with the launch rows.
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
