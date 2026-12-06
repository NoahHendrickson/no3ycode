/**
 * Threads in a conversation as a light tree — see `.fork/customizations.yaml#fork-thread-launch-cards`.
 * A reply's thread rows (its launches and finished reports) hang off it above its actions. Rows read
 * the thread live and open it in a split beside this conversation.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";
import { type ComponentProps, type ReactNode, use } from "react";

import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { cn } from "~/lib/utils";
import { useEnvironmentThreadRefs, useQuietThreadShell } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useUiStateStore } from "~/uiStateStore";

import { useBotThreadRowChips } from "../bots/BotThreadRowChips";
import { useForkThreadProvider } from "../forkThreadModel";
import { ForkThreadNextSteps } from "../nextSteps/ForkNextSteps";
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
import { forkThreadRowItems, useForkTimelineCards } from "./forkMergeCards";
import { useMergedThreads } from "./forkMergeStrips";
import { ForkNeedsYouCard } from "./ForkNeedsYouCard";
import { ForkLinkPullRequestChip, ForkThreadReadyToMerge } from "./ForkThreadReadyToMerge";
import { ForkThreadRequestCard } from "./ForkThreadRequestCard";
import { readyCardsShown } from "./mergeRequests";
import {
  readyCardLink,
  threadRowLiveState,
  threadRowMergedPullRequest,
  threadRowTurnOf,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import {
  type ForkThreadLaunch,
  threadLaunchActivityLine,
} from "@t3tools/client-runtime/fork-thread-launches";
import { type ForkThreadRow, forkThreadRowRef, launchThreadRef } from "./threadLaunch.logic";
import {
  ForkMergeStripLineView,
  ForkMergeStripView,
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

/** A thread's live read for its row or its card: its mark wearing its status, title, failure and
    background-work lines, and its pull requests. */
function useForkThreadRowModel(
  threadRef: ScopedThreadRef,
  fallbackTitle: string | null,
  hostRef: ScopedThreadRef | null,
) {
  const openThread = useOpenThreadBeside(hostRef, threadRef);
  const openPrLink = useOpenPrLink(threadRef);
  const thread = useQuietThreadShell(threadRef);
  const threadKey = scopedThreadKey(threadRef);
  const cardStatus = useForkThreadRowStatus(thread, threadKey);
  const status = cardStatus?.topStatus ?? null;
  const live = threadRowLiveState(thread, threadRowTurnOf(cardStatus?.status ?? null));
  // The panel row's chips. A ready card's PR is the thread's current link, so the first chip.
  const chips = useBotThreadRowChips(thread, threadRef.environmentId);
  const title = thread?.title ?? fallbackTitle ?? "Thread";
  return {
    thread,
    live,
    chips,
    openThread,
    view: {
      mark:
        thread === null ? (
          <ForkThreadRowMark provider={null} status={status} seed={threadKey} />
        ) : (
          <ThreadMark thread={thread} status={status} seed={threadKey} />
        ),
      title,
      statusLabel: status?.label ?? null,
      error: status?.label === "Failed" ? threadLaunchActivityLine(thread?.source.lastError) : null,
      activity: live.activity,
      onOpenPullRequest: openPrLink,
      onOpenThread: openThread,
    },
  };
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
  const model = useForkThreadRowModel(props.threadRef, props.fallbackTitle, props.hostRef);
  return (
    <ForkThreadHookRowView
      kind={props.kind === "launch" ? "started" : props.kind}
      arm={props.arm}
      chips={model.chips}
      {...model.view}
    />
  );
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
    reply's text links draws no row there; only its ready-to-merge card or the next steps it offers. */
export function ForkThreadRowList(props: {
  readonly rows: ReadonlyArray<ForkThreadRow>;
  readonly className?: string;
}) {
  const ctx = use(TimelineRowCtx);
  const items = forkThreadRowItems(
    props.rows,
    useForkTimelineCards(ctx.forkMergeCardPlacesKey, useForkThreadHost() !== null),
    useMergedThreads(props.rows, ctx.activeThreadEnvironmentId),
    ctx.activeThreadEnvironmentId,
  );
  if (items.length === 0) return null;
  return (
    // Empty when every thread is linked in the text and none has a card; then it takes no room.
    <ul
      className={cn("flex flex-col gap-px ps-1 empty:hidden", props.className)}
      data-fork-thread-launch-cards=""
    >
      {items.map((item) => {
        switch (item.kind) {
          case "card":
            return (
              <RowItem key={item.id}>
                {item.card.kind === "needs-you" ? (
                  <ForkNeedsYouCard card={item.card} hostRef={ctx.threadRef} />
                ) : (
                  <ForkMergeCard card={item.card} hostRef={ctx.threadRef} />
                )}
              </RowItem>
            );
          case "strip":
            return (
              <RowItem key={item.id} card>
                <ForkMergeStrip threadRefs={item.threadRefs} hostRef={ctx.threadRef} />
              </RowItem>
            );
          case "row":
            return <ThreadRow key={item.id} row={item.row} />;
          case "offer":
            return <MergedThreadOffer key={item.id} row={item.row} />;
        }
      })}
    </ul>
  );
}

function ThreadRow({ row }: { readonly row: ForkThreadRow }) {
  // Only the row knows, live, whether a linked thread still draws a card.
  const linked = row.linked === true;
  return row.kind === "launch" ? (
    <LaunchThreadRow launch={row.launch} linked={linked} />
  ) : (
    <ReportThreadRow report={row.report} label={row.label} linked={linked} />
  );
}

/** Merged PRs as one strip, a line per thread, in the order their rows would have drawn. */
function ForkMergeStrip(props: {
  readonly threadRefs: ReadonlyArray<ScopedThreadRef>;
  readonly hostRef: ScopedThreadRef | null;
}) {
  return (
    <ForkMergeStripView>
      {props.threadRefs.map((threadRef) => (
        <MergeStripLine
          key={scopedThreadKey(threadRef)}
          threadRef={threadRef}
          hostRef={props.hostRef}
        />
      ))}
    </ForkMergeStripView>
  );
}

/** A thread's merged PR: the composer's chip, the PR's title, the thread, then the diff, or what
    the thread is up to since (its failure, its background work). */
function MergeStripLine(props: {
  readonly threadRef: ScopedThreadRef;
  readonly hostRef: ScopedThreadRef | null;
}) {
  const { thread, view } = useForkThreadRowModel(props.threadRef, null, props.hostRef);
  const link = thread === null ? null : threadRowMergedPullRequest(thread);
  if (thread === null || link === null) return null;
  return (
    <ForkMergeStripLineView
      pullRequestChip={
        <ForkLinkPullRequestChip thread={thread} link={link} onOpenThread={view.onOpenThread} />
      }
      title={link.snapshot?.title ?? thread.title}
      mark={view.mark}
      threadTitle={view.title}
      statusLabel={view.statusLabel}
      // A merged thread is usually archived next, which says nothing the merge doesn't.
      note={view.error ?? (thread.archivedAt === null ? view.activity : null)}
      additions={link.snapshot?.additions ?? null}
      deletions={link.snapshot?.deletions ?? null}
      onOpenThread={view.onOpenThread}
    />
  );
}

/** One item of a reply's row list; a card keeps 4px (with the list's gap-px) above the next row. */
function RowItem(props: { readonly card?: boolean; readonly children: ReactNode }) {
  return (
    <li className={cn("max-w-full", props.card === true && "not-last:pb-0.75")}>
      {props.children}
    </li>
  );
}

/** A launch's thread row; a placeholder while the launch is pending. */
function LaunchThreadRow(props: { readonly launch: ForkThreadLaunch; readonly linked: boolean }) {
  const ctx = use(TimelineRowCtx);
  const threadRef = launchThreadRef(props.launch, ctx.activeThreadEnvironmentId);
  if (threadRef === null) {
    return (
      <RowItem>
        <PendingLaunchRow launch={props.launch} />
      </RowItem>
    );
  }
  return (
    <LaunchedThreadRow
      threadRef={threadRef}
      fallbackTitle={props.launch.title}
      hostRef={ctx.threadRef}
      linked={props.linked}
    />
  );
}

/** A started launch: its ready-to-merge card, headed by the thread, while its PR reads ready; else
    the next steps it offers; else its row, or nothing where the reply's text links it. */
function LaunchedThreadRow(props: {
  readonly threadRef: ScopedThreadRef;
  readonly fallbackTitle: string | null;
  readonly hostRef: ScopedThreadRef | null;
  readonly linked: boolean;
}) {
  const { thread, live, chips, openThread, view } = useForkThreadRowModel(
    props.threadRef,
    props.fallbackTitle,
    props.hostRef,
  );
  const offer = thread?.source.forkNextSteps;
  const ready = readyCardLink(live, readyCardsShown);
  if (ready !== null && thread !== null) {
    return (
      <RowItem card>
        <ForkThreadReadyToMerge
          thread={thread}
          link={ready}
          ready={live.ready !== null}
          onOpenThread={openThread}
          head={
            <ForkThreadHookRowView kind="started" arm="none" chips={chips.slice(1)} {...view} />
          }
        />
      </RowItem>
    );
  }
  if (offer !== undefined) {
    return (
      <OfferItem
        offer={offer}
        threadRef={props.threadRef}
        row={<ForkThreadHookRowView kind="started" arm="down" chips={chips} {...view} />}
      />
    );
  }
  if (props.linked) return null;
  return (
    <RowItem>
      <ForkThreadHookRowView kind="started" chips={chips} {...view} />
    </RowItem>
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

/** A finished report's thread row inside a reply, or the next steps it offers; its notice when the
    thread is not listed. Where the reply's text links the thread, only the next steps. */
function ReportThreadRow(props: {
  readonly report: ForkWorkReport;
  readonly label: string;
  readonly linked: boolean;
}) {
  const { thread, environmentId } = useForkWorkReportThread(props.report);
  if (thread === null) {
    return props.linked ? null : (
      <RowItem>
        <span className="text-sm text-muted-foreground">{props.label}</span>
      </RowItem>
    );
  }
  return (
    <ThreadOfferOrRow
      threadRef={scopeThreadRef(environmentId, thread.id)}
      kind="report"
      report={props.report}
      without={props.linked ? "nothing" : "row"}
      place="list"
    />
  );
}

/** What a merged thread offers next: its row there is the strip. */
function MergedThreadOffer({ row }: { readonly row: ForkThreadRow }) {
  const threadRef = forkThreadRowRef(row, use(TimelineRowCtx).activeThreadEnvironmentId);
  return threadRef === null ? null : (
    <ThreadOfferOrRow
      threadRef={threadRef}
      kind={row.kind === "launch" ? "started" : "report"}
      report={row.kind === "report" ? row.report : null}
      without="nothing"
      place="list"
    />
  );
}

/** The next steps a thread offers, headed by its row; `without` an offer, the row or nothing.
    A thread can have several report rows, so only the offering turn's draws the offer. */
function ThreadOfferOrRow(props: {
  readonly threadRef: ScopedThreadRef;
  readonly kind: "started" | "report";
  /** The report the row stands for; null for a launch's row. */
  readonly report: ForkWorkReport | null;
  readonly without: "row" | "nothing";
  /** A reply's row list, or a notice of its own. */
  readonly place: "list" | "notice";
}) {
  const { threadRef, kind, report, place } = props;
  const hostRef = use(TimelineRowCtx).threadRef;
  const { thread, chips, view } = useForkThreadRowModel(threadRef, null, hostRef);
  const open = thread?.source.forkNextSteps;
  const offer =
    open === undefined ||
    (report !== null && !report.key.startsWith(`${threadRef.threadId}:${open.runId}:`))
      ? null
      : open;
  if (offer === null && props.without === "nothing") return null;
  const row = (
    <ForkThreadHookRowView
      kind={kind}
      arm={offer === null ? "up" : "down"}
      chips={chips}
      {...view}
    />
  );
  if (offer === null) return place === "list" ? <RowItem>{row}</RowItem> : row;
  return place === "list" ? (
    <OfferItem offer={offer} threadRef={threadRef} row={row} />
  ) : (
    // The notice's own inset, cancelled so the card lines up with the composer.
    <ForkThreadNextSteps offer={offer} threadRef={threadRef} row={row} className="-ms-2" />
  );
}

/** A thread's offer in a reply's row list, 4px clear of the rows around it. The card cancels the
    list's and the reply's insets. */
function OfferItem(props: Omit<ComponentProps<typeof ForkThreadNextSteps>, "className">) {
  return (
    <li className="not-first:pt-1 not-last:pb-1">
      <ForkThreadNextSteps {...props} className="-ms-2 -me-1" />
    </li>
  );
}

/** A work report's notice where its reply does not carry it: its thread's row, or the card of
    the question or approval it waits on, or its merge strip once its PR merged (a finished
    report only). The plain notice shows when its thread is not on this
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
  const { needsYou } = useForkTimelineCards(ctx.forkMergeCardPlacesKey, host !== null);
  // The card stands at its report even when that thread lives on another environment.
  if (needsYou?.anchor.kind === "report" && needsYou.anchor.reportKey === key) {
    // Set off from its neighbours as the request cards it stands for (forkTranscriptSpacing).
    return (
      <div className="ps-2 pt-(--fork-request-card-above) pb-(--fork-request-card-below)">
        <ForkNeedsYouCard card={needsYou} hostRef={ctx.threadRef} />
      </div>
    );
  }
  if (thread === null) return props.fallback;
  const request = props.report.requestKind;
  const threadRef = scopeThreadRef(environmentId, thread.id);
  const threadRow = (
    <ForkThreadHookRow
      kind="report"
      threadRef={threadRef}
      fallbackTitle={null}
      hostRef={ctx.threadRef}
    />
  );
  const notice = { threadRef, kind: "report", report: props.report, place: "notice" } as const;
  const requestId = forkWorkReportRequestId(key, thread.id);
  // This report's request waits in the "needs you" card: the report is the thread's row, its
  // question answered in the card.
  const stacked =
    request !== null &&
    needsYou !== null &&
    needsYou.lines.some(
      (line) =>
        line.kind === "ask" &&
        line.requestId === requestId &&
        line.threadRef.threadId === thread.id,
    );
  if (stacked) return <div className="ps-2">{threadRow}</div>;
  const answered =
    request === null || host === null ? null : (
      <host.AnsweredRequest
        thread={thread}
        reportKey={key}
        requestId={requestId}
        hostRef={ctx.threadRef}
        kind={request}
        fallback={launchedHere ? null : threadRow}
      />
    );
  // A question or approval still open is answered right here; once settled the host draws it.
  // Only a host that answers inline does; elsewhere its report is the thread's row alone. Inset
  // as a reply's text is, so its hook lines up with the launch rows.
  return (
    <div className="ps-2">
      {request === null && threadRowMergedPullRequest(thread) !== null ? (
        <>
          <ForkMergeStrip threadRefs={[threadRef]} hostRef={ctx.threadRef} />
          <ThreadOfferOrRow {...notice} without="nothing" />
        </>
      ) : request === null || host === null ? (
        <ThreadOfferOrRow {...notice} without="row" />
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
