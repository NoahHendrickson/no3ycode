/**
 * Everything in a conversation waiting on the owner at once, as one card — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Asks come oldest first, each answered in
 * place under its line, then ready PRs.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useState } from "react";

import { useQuietThreadShell } from "~/state/entities";
import { formatRelativeTime } from "~/timestampFormat";

import { useRelativeTimeTick } from "../scheduled/useRelativeTimeTick";
import type { ForkNeedsYouCardLine, PlacedForkNeedsYouCard } from "./forkMergeCards";
import { MergeAll, MergeCardLine } from "./ForkMergeCard";
import { ThreadMark, useForkThreadRowStatus, useOpenThreadBeside } from "./ForkThreadLaunchCards";
import { ThreadApproval, ThreadQuestion } from "./ForkThreadRequestCard";
import { recordReadyCardShown, useOffersMergeAll } from "./mergeRequests";
import {
  ForkMergeCardLineView,
  ForkMergeCardView,
  ForkNeedsYouRequestView,
  ForkNeedsYouToggleView,
} from "./threadCardViews";

type AskLine = Extract<ForkNeedsYouCardLine, { kind: "ask" }>;

export function ForkNeedsYouCard(props: {
  readonly card: PlacedForkNeedsYouCard;
  /** The conversation the card sits in, which a thread opens beside. */
  readonly hostRef: ScopedThreadRef | null;
}) {
  const { card } = props;
  const asks = card.lines.filter((line): line is AskLine => line.kind === "ask");
  // The oldest ask opens with the card, so answering stays where the question is.
  const [open, setOpen] = useState<string | null>(() =>
    asks[0] === undefined ? null : scopedThreadKey(asks[0].threadRef),
  );
  const nowMs = useRelativeTimeTick(60_000);
  const mergeAll = card.mergeAll;
  const first = mergeAll?.lines[0]?.threadRef ?? null;
  const projectId = useQuietThreadShell(first)?.projectId ?? null;
  // As the ready merge card: Merge all only while every one of its PRs is ready.
  const allReady = mergeAll !== null && mergeAll.lines.every((line) => line.stage.kind === "ready");
  const offersAll = useOffersMergeAll(
    first?.environmentId ?? card.lines[0]!.threadRef.environmentId,
    projectId,
    allReady ? mergeAll.lines.map((line) => line.pr) : [],
  );
  const mergesAll = allReady && offersAll === true;
  return (
    <ForkMergeCardView
      kind="needs-you"
      // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
      title={`${card.lines.length} need you`}
      aside={
        mergeAll === null ? null : (
          <MergeAll card={mergeAll} projectId={projectId} enabled={mergesAll} />
        )
      }
      lines={card.lines.map((line) => {
        const key = scopedThreadKey(line.threadRef);
        if (line.kind === "ready") {
          // The card holds the PR as its own ready card would, should checks run again.
          recordReadyCardShown(line.pr.url);
          return (
            <MergeCardLine
              key={key}
              line={line}
              now={false}
              offersMerge={!mergesAll}
              hostRef={props.hostRef}
            />
          );
        }
        return (
          <AskLineItem
            key={key}
            line={line}
            open={open === key}
            onToggle={() => setOpen((current) => (current === key ? null : key))}
            waited={formatRelativeTime(line.since, nowMs)?.value ?? null}
            hostRef={props.hostRef}
          />
        );
      })}
    />
  );
}

function AskLineItem(props: {
  readonly line: AskLine;
  readonly open: boolean;
  readonly onToggle: () => void;
  /** How long it has waited, e.g. "4h". */
  readonly waited: string | null;
  readonly hostRef: ScopedThreadRef | null;
}) {
  const { threadRef, requestId, request } = props.line;
  const thread = useQuietThreadShell(threadRef);
  const threadKey = scopedThreadKey(threadRef);
  const status = useForkThreadRowStatus(thread, threadKey)?.topStatus ?? null;
  const openThread = useOpenThreadBeside(props.hostRef, threadRef);
  return (
    <>
      <ForkMergeCardLineView
        mark={
          thread === null ? null : <ThreadMark thread={thread} status={status} seed={threadKey} />
        }
        chip={null}
        title={thread?.title ?? ""}
        stage=""
        note={props.waited ?? undefined}
        action={
          <ForkNeedsYouToggleView request={request} open={props.open} onClick={props.onToggle} />
        }
        tone="now"
        onOpenThread={openThread}
      />
      {props.open && thread !== null ? (
        <ForkNeedsYouRequestView request={request}>
          {request === "question" ? (
            <ThreadQuestion thread={thread} hostRef={props.hostRef} requestId={requestId} inStack />
          ) : (
            <ThreadApproval thread={thread} requestId={requestId} />
          )}
        </ForkNeedsYouRequestView>
      ) : null}
    </>
  );
}
