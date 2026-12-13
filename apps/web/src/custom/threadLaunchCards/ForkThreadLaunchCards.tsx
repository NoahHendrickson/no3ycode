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
import { ArrowRightIcon } from "../icons/lucide-hugeicons";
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
import {
  ForkLaunchedThreadIdsContext,
  SprintSplitSelection,
  useForkThreadHost,
} from "./forkThreadHost";
import { ForkMergeCard } from "./ForkMergeCard";
import { useForkTimelineCards, useForkRowThreads } from "./forkMergeCards";
import { ForkNeedsYouCard } from "./ForkNeedsYouCard";
import { ForkThreadReadyToMerge, linkedPullRequestLine } from "./ForkThreadReadyToMerge";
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
import { forkRequestPlace, forkThreadRowItems } from "@t3tools/client-runtime/fork-timeline-cards";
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
  const split = use(SprintSplitSelection);
  const cardStatus = useForkThreadRowStatus(thread, threadKey);
  const status = cardStatus?.topStatus ?? null;
  const live = threadRowLiveState(thread, threadRowTurnOf(cardStatus?.status ?? null));
  // The panel row's chips.
  const chips = useBotThreadRowChips(thread, threadRef.environmentId);
  const title = thread?.title ?? fallbackTitle ?? "Thread";
  return {
    thread,
    live,
    chips,
    view: {
      selected: split?.childKey === threadKey,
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

function ConversationThreadRow({
  selected,
  ...props
}: ComponentProps<typeof ForkThreadHookRowView> & { readonly selected: boolean }) {
  const row = <ForkThreadHookRowView {...props} />;
  return selected ? (
    <div
      aria-current="page"
      className="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-accent"
    >
      {row}
      <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
    </div>
  ) : (
    row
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
  const model = useForkThreadRowModel(props.threadRef, props.fallbackTitle, props.hostRef);
  return (
    <ConversationThreadRow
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
    reply's text links draws no row there; only its ready-to-merge card or the next steps it offers.
    The list is the transcript's width, which its cards fill (owner, 2026-12-07); rows inset themselves. */
export function ForkThreadRowList(props: {
  /** The timeline row the list sits in. */
  readonly listId: string;
  readonly rows: ReadonlyArray<ForkThreadRow>;
  readonly className?: string;
}) {
  const ctx = use(TimelineRowCtx);
  const items = forkThreadRowItems(
    props.listId,
    props.rows,
    useForkTimelineCards(),
    useForkRowThreads(props.rows, ctx.activeThreadEnvironmentId),
    (row) => forkThreadRowRef(row, ctx.activeThreadEnvironmentId),
  );
  if (items.length === 0) return null;
  return (
    <ul className={cn("flex flex-col gap-px", props.className)} data-fork-thread-launch-cards="">
      {items.map((item) => {
        switch (item.kind) {
          case "card":
            return (
              <RowItem key={item.id} card>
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
  return row.kind === "launch" ? (
    <LaunchThreadRow launch={row.launch} />
  ) : (
    <ReportThreadRow report={row.report} label={row.label} />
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
      {...linkedPullRequestLine(thread, link, view)}
      // A merged thread is usually archived next, which says nothing the merge doesn't.
      note={view.error ?? (thread.archivedAt === null ? view.activity : null)}
      additions={link.snapshot.additions ?? null}
      deletions={link.snapshot.deletions ?? null}
    />
  );
}

/** One item of a row list: a thread's row, or a card, 4px (with the list's gap-px) above the next. */
function RowItem(props: { readonly card?: boolean; readonly children: ReactNode }) {
  return <li className={props.card ? "not-last:pb-0.75" : "ps-2 pe-1"}>{props.children}</li>;
}

/** A launch's thread row; a placeholder while the launch is pending. */
function LaunchThreadRow(props: { readonly launch: ForkThreadLaunch }) {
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
    />
  );
}

/** A started launch: its ready-to-merge card while its PR reads ready; else
    the next steps it offers; else its row. */
function LaunchedThreadRow(props: {
  readonly threadRef: ScopedThreadRef;
  readonly fallbackTitle: string | null;
  readonly hostRef: ScopedThreadRef | null;
}) {
  const { thread, live, chips, view } = useForkThreadRowModel(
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
          view={view}
        />
      </RowItem>
    );
  }
  if (offer !== undefined) {
    return (
      <OfferItem
        offer={offer}
        threadRef={props.threadRef}
        row={<ConversationThreadRow kind="started" arm="down" chips={chips} {...view} />}
      />
    );
  }
  return (
    <RowItem>
      <ConversationThreadRow kind="started" chips={chips} {...view} />
    </RowItem>
  );
}

/** The reporting machine is absent on local reports. */
function useForkWorkReportThread(report: ForkWorkReport) {
  const active = use(TimelineRowCtx).activeThreadEnvironmentId;
  const environmentId = report.environmentId ?? active;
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
    thread is not listed. */
function ReportThreadRow(props: { readonly report: ForkWorkReport; readonly label: string }) {
  const { thread, environmentId } = useForkWorkReportThread(props.report);
  if (thread === null) {
    return (
      <RowItem>
        <span className="text-sm text-muted-foreground">{props.label}</span>
      </RowItem>
    );
  }
  return (
    <ThreadOfferOrRow
      threadRef={scopeThreadRef(environmentId, thread.id)}
      kind="report"
      without="row"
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
      without="nothing"
      place="list"
    />
  );
}

/** The next steps a thread offers, headed by its row; `without` an offer, the row or nothing. */
function ThreadOfferOrRow(props: {
  readonly threadRef: ScopedThreadRef;
  readonly kind: "started" | "report";
  readonly without: "row" | "nothing";
  /** A reply's row list, or a notice of its own. */
  readonly place: "list" | "notice";
}) {
  const { threadRef, kind, place } = props;
  const hostRef = use(TimelineRowCtx).threadRef;
  const { thread, chips, view } = useForkThreadRowModel(threadRef, null, hostRef);
  const offer = thread?.source.forkNextSteps;
  if (offer === undefined && props.without === "nothing") return null;
  const row = (
    <ConversationThreadRow
      kind={kind}
      arm={offer === undefined ? "up" : "down"}
      chips={chips}
      {...view}
    />
  );
  if (offer === undefined) {
    return place === "list" ? <RowItem>{row}</RowItem> : <div className="ps-2">{row}</div>;
  }
  return place === "list" ? (
    <OfferItem offer={offer} threadRef={threadRef} row={row} />
  ) : (
    <ForkThreadNextSteps offer={offer} threadRef={threadRef} row={row} />
  );
}

/** A thread's offer in a reply's row list, 4px clear of the rows around it. */
function OfferItem(props: ComponentProps<typeof ForkThreadNextSteps>) {
  return (
    <li className="not-first:pt-1 not-last:pb-1">
      <ForkThreadNextSteps {...props} />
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
  const { needsYou } = useForkTimelineCards();
  const request = props.report.requestKind;
  const requestId = threadId === null ? null : forkWorkReportRequestId(key, threadId);
  const place =
    request === null ? null : forkRequestPlace({ needsYou }, { reportKey: key, requestId }, thread);
  if (place === "needs-you" && needsYou !== null) {
    // Set off from its neighbours as the request cards it stands for (forkTranscriptSpacing).
    return (
      <div className="pt-(--fork-request-card-above) pb-(--fork-request-card-below)">
        <ForkNeedsYouCard card={needsYou} hostRef={ctx.threadRef} />
      </div>
    );
  }
  if (thread === null) return props.fallback;
  const threadRef = scopeThreadRef(environmentId, thread.id);
  const threadRow = (
    <ForkThreadHookRow
      kind="report"
      threadRef={threadRef}
      fallbackTitle={null}
      hostRef={ctx.threadRef}
    />
  );
  // The question is answered in the card, so the report is the thread's row.
  if (place === "in-needs-you") return <div className="ps-2">{threadRow}</div>;
  if (request === null) {
    const notice = { threadRef, kind: "report", place: "notice" } as const;
    return threadRowMergedPullRequest(thread) === null ? (
      // The thread's only finished report drawn (forkLaunchedThreads), so its offer shows once.
      <ThreadOfferOrRow {...notice} without="row" />
    ) : (
      <div>
        <ForkMergeStrip threadRefs={[threadRef]} hostRef={ctx.threadRef} />
        <ThreadOfferOrRow {...notice} without="nothing" />
      </div>
    );
  }
  const answered =
    host === null ? null : (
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
      {host === null ? (
        threadRow
      ) : place === "open" && requestId !== null ? (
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
