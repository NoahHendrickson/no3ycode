/**
 * Threads in a conversation as a light tree — see `.fork/customizations.yaml#fork-thread-launch-cards`.
 * A reply's launches, and the threads whose reports woke it, hang off it above its actions. Rows read
 * the thread live and open it in a split beside this conversation.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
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

import { BotThreadRowChips, useBotThreadRowChips } from "../bots/BotThreadRowChips";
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
import { ForkLaunchedThreadIdsContext, useForkThreadHost } from "./forkThreadHost";
import { ForkThreadReadyToMerge } from "./ForkThreadReadyToMerge";
import { FORK_THREAD_CARD_SURFACE, ForkThreadRequestCard } from "./ForkThreadRequestCard";
import {
  type ForkReplyReport,
  type ForkThreadLaunch,
  readyCardLink,
  threadLaunchActivityLine,
  threadRowLiveState,
} from "./threadLaunch.logic";

/** PRs whose ready-to-merge card has shown, so a remounted row keeps it. */
const readyCardsShown = new Set<string>();

const HOOK_STROKE = { fill: "none", stroke: "currentColor", strokeWidth: 1.25 } as const;

/** The hook that ties a row to the reply above it, or, flipped, to the card under it. */
function Hook(props: { readonly arm?: "up" | "down" | undefined }) {
  // Drawn, not bordered: Chromium rounds a 1.25px border down to 1px. The down arm hangs below the
  // row by a transform, so it can be longer without making the row taller.
  return props.arm === "down" ? (
    <svg
      aria-hidden
      viewBox="0 0 10 16"
      className="h-4 w-2.5 shrink-0 translate-y-1/2 self-center text-muted-foreground/40"
    >
      <path d="M0.625 16V4A3.375 3.375 0 0 1 4 0.625H10" {...HOOK_STROKE} />
    </svg>
  ) : (
    <svg
      aria-hidden
      viewBox="0 0 10 10"
      className="mb-1.5 h-2.5 w-2.5 shrink-0 self-center text-muted-foreground/40"
    >
      <path d="M0.625 0V6A3.375 3.375 0 0 0 4 9.375H10" {...HOOK_STROKE} />
    </svg>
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
  const { activity } = live;
  // A launch row offers its ready PR on the line below, so the row leaves that chip to it.
  const ready = props.kind === "launch" ? readyCardLink(live, readyCardsShown) : null;
  // The panel row's chips. The card's PR is the thread's current link, so its own, the first chip.
  const chips = useBotThreadRowChips(thread, threadRef.environmentId);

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
        onClick={openThread}
      >
        {thread === null ? null : <ThreadProviderMark thread={thread} />}
        <span className="truncate">{title}</span>
        <span className="flex size-4 shrink-0 items-center justify-center">
          <SidebarV2StatusMark status={status} seed={threadKey} idle="dot" celebrate={false} />
        </span>
        {error === null ? null : <span className="min-w-0 truncate text-xs">{error}</span>}
      </button>
      <BotThreadRowChips
        chips={ready === null ? chips : chips.slice(1)}
        onOpen={openPrLink}
        className="flex shrink-0 items-center gap-1.5 text-xs"
      />
      {activity === null ? null : <span className="min-w-0 truncate text-xs">{activity}</span>}
    </div>
  );
  if (!hasCard) return row;
  return (
    <div className="flex max-w-full flex-col gap-2">
      {/* Set in from the card's edge, so the arm drops onto the card rather than its corner. */}
      <div className="ps-3">{row}</div>
      <div className={`${FORK_THREAD_CARD_SURFACE} w-fit max-w-xl px-3 py-2.5`}>
        <ForkThreadReadyToMerge
          thread={thread}
          link={ready}
          ready={live.ready !== null}
          onOpenThread={openThread}
        />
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

/** The rows of threads whose finished reports a reply carries, set as its launch rows are. */
export function ForkThreadReportList(props: {
  readonly reports: ReadonlyArray<ForkReplyReport>;
  readonly className?: string;
}) {
  return (
    <ul className={cn("flex flex-col gap-1", props.className)}>
      {props.reports.map(({ id, report, label }) => (
        <li key={id} className="max-w-full">
          <ForkWorkReportRow
            report={report}
            fallback={<span className="ps-1 text-sm text-muted-foreground">{label}</span>}
            inReply
          />
        </li>
      ))}
    </ul>
  );
}

/** A work report's notice as the row of the thread it came from: in its reply, or a card.
    The plain notice shows when its thread is not on this machine's list. */
export function ForkWorkReportRow(props: {
  readonly report: ForkWorkReport;
  readonly fallback: ReactNode;
  /** Inside a reply, which already sets in its text. */
  readonly inReply?: boolean;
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
  // Only a host that answers inline does: a Petal asks above its composer, so its report is the
  // thread's row alone. Inset as a reply's text is, so its hook lines up with the launch rows.
  return (
    <div className={props.inReply === true ? "ps-1" : "ps-2"}>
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
