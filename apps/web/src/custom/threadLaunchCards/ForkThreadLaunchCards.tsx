/**
 * Threads in a conversation as a light tree — see `.fork/customizations.yaml#fork-thread-launch-cards`.
 * A reply's thread rows (its launches and finished reports) hang off it above its actions. Rows read
 * the thread live and open it in a split beside this conversation.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";
import { type MouseEvent, type ReactNode, use } from "react";

import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { cn } from "~/lib/utils";
import { useEnvironmentThreadRefs, useQuietThreadShell } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useUiStateStore } from "~/uiStateStore";

import {
  type BotThreadRowChip,
  BotThreadRowChips,
  useBotThreadRowChips,
} from "../bots/BotThreadRowChips";
import { useForkThreadProvider } from "../forkThreadModel";
import { ForkThreadProviderMark } from "../ForkThreadProviderMark";
import { resolveSidebarV2CardStatus } from "../sidebarV2CardStatus";
import { SidebarV2StatusBadge, type SidebarV2TopStatusMark } from "../SidebarV2StatusIndicator";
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
import { ForkThreadReadyToMerge } from "./ForkThreadReadyToMerge";
import { ForkThreadRequestCard } from "./ForkThreadRequestCard";
import {
  readyCardLink,
  threadRowLiveState,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import {
  type ForkThreadLaunch,
  type ForkThreadRow,
  threadLaunchActivityLine,
  threadRowTurnOf,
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

/** A row over the card it heads, its down arm dropping onto the card. */
export function HookedCard(props: {
  readonly row: ReactNode;
  readonly children: ReactNode;
  readonly requestKind?: "question" | "approval" | undefined;
}) {
  return (
    <div
      className="flex max-w-full flex-col gap-2"
      data-fork-thread-request-card={props.requestKind}
    >
      {/* Set in from the card's edge, so the arm drops onto the card rather than its corner. */}
      <div className="ps-3">{props.row}</div>
      {props.children}
    </div>
  );
}

/** @public — a thread's hooked row as drawn, from plain props; Storybook renders it on its own. */
export function ForkThreadHookRowView(props: {
  readonly kind: "started" | "report" | "request";
  readonly arm?: "up" | "down" | undefined;
  /** The provider mark wearing the thread's status (SidebarV2StatusBadge). */
  readonly mark: ReactNode;
  readonly title: string;
  /** Read to screen readers; null while the thread is idle. */
  readonly statusLabel: string | null;
  readonly error: string | null;
  readonly chips: ReadonlyArray<BotThreadRowChip>;
  readonly onOpenPullRequest: (event: MouseEvent<HTMLElement>, url: string) => void;
  readonly activity: string | null;
  readonly onOpenThread: () => void;
}) {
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

/** A thread as one hooked row: its provider mark wearing its status, title, its pull requests. */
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
  const live = threadRowLiveState(thread, threadRowTurnOf(cardStatus?.status ?? null));
  const { activity } = live;
  // A launch row offers its ready PR on the line below, so the row leaves that chip to it.
  const ready = props.kind === "launch" ? readyCardLink(live, readyCardsShown) : null;
  // The panel row's chips. The card's PR is the thread's current link, so its own, the first chip.
  const chips = useBotThreadRowChips(thread, threadRef.environmentId);

  const hasCard = ready !== null && thread !== null;
  const row = (
    <ForkThreadHookRowView
      kind={props.kind === "launch" ? "started" : props.kind}
      arm={hasCard ? "down" : props.arm}
      mark={
        thread === null ? (
          <SidebarV2StatusBadge status={{ mark: status, seed: threadKey, celebrate: false }} />
        ) : (
          <ThreadMark thread={thread} status={status} seed={threadKey} />
        )
      }
      title={title}
      statusLabel={status?.label ?? null}
      error={error}
      chips={ready === null ? chips : chips.slice(1)}
      onOpenPullRequest={openPrLink}
      activity={activity}
      onOpenThread={openThread}
    />
  );
  if (!hasCard) return row;
  return (
    <HookedCard row={row}>
      <ForkThreadReadyToMerge
        thread={thread}
        link={ready}
        ready={live.ready !== null}
        onOpenThread={openThread}
      />
    </HookedCard>
  );
}

/** The provider the thread runs on, ahead of its name, wearing the thread's status; the status
    alone until the provider is known. */
function ThreadMark(props: {
  readonly thread: EnvironmentThreadShell;
  readonly status: SidebarV2TopStatusMark | null;
  readonly seed: string;
}) {
  const provider = useForkThreadProvider(props.thread);
  return (
    <SidebarV2StatusBadge status={{ mark: props.status, seed: props.seed, celebrate: false }}>
      {provider.driver === null ? null : <ForkThreadProviderMark provider={provider} size="md" />}
    </SidebarV2StatusBadge>
  );
}

/** A reply's thread rows (or a turn's launches with no reply), one hooked row each. */
export function ForkThreadRowList(props: {
  readonly rows: ReadonlyArray<ForkThreadRow>;
  readonly className?: string;
}) {
  const ctx = use(TimelineRowCtx);
  return (
    <ul
      className={cn("flex flex-col gap-1 ps-1", props.className)}
      data-fork-thread-launch-cards=""
    >
      {props.rows.map((row) => (
        <li key={row.id} className="max-w-full">
          {row.kind === "report" ? (
            <ReportThreadRow report={row.report} label={row.label} />
          ) : row.launch.threadId === null ? (
            <PendingLaunchRow launch={row.launch} />
          ) : (
            <ForkThreadHookRow
              kind="launch"
              threadRef={scopeThreadRef(
                row.launch.environmentId ?? ctx.activeThreadEnvironmentId,
                row.launch.threadId,
              )}
              fallbackTitle={row.launch.title}
              hostRef={ctx.threadRef}
            />
          )}
        </li>
      ))}
    </ul>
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
function ReportThreadRow(props: { readonly report: ForkWorkReport; readonly label: string }) {
  const ctx = use(TimelineRowCtx);
  const { thread, environmentId } = useForkWorkReportThread(props.report);
  if (thread === null) return <span className="text-sm text-muted-foreground">{props.label}</span>;
  return (
    <ForkThreadHookRow
      kind="report"
      threadRef={scopeThreadRef(environmentId, thread.id)}
      fallbackTitle={null}
      hostRef={ctx.threadRef}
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
