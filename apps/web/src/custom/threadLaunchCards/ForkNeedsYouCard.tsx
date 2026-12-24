/**
 * Everything in a conversation waiting on the owner at once, as one card — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Asks come oldest first, each answered in
 * place under its line, then ready PRs.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type {
  ForkNeedsYouCardLine,
  PlacedForkNeedsYouCard,
} from "@t3tools/client-runtime/fork-timeline-cards";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useMessages } from "gt-react";
import { useState } from "react";

import { useQuietThreadShell } from "~/state/entities";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";

import { useRelativeTimeTick } from "../scheduled/useRelativeTimeTick";
import { ForkAnswering } from "./ForkAnswering";
import { MergeCardLine, useMergeAll } from "./ForkMergeCard";
import { ThreadMark, useForkThreadRowStatus, useOpenThreadBeside } from "./ForkThreadLaunchCards";
import { ThreadApproval, ThreadQuestion } from "./ForkThreadRequestCard";
import { recordReadyCardShown } from "./mergeRequests";
import {
  ForkMergeCardLineView,
  ForkMergeCardView,
  ForkNeedsYouRequestView,
  ForkNeedsYouToggleView,
} from "./threadCardViews";

type AskLine = Extract<ForkNeedsYouCardLine, { kind: "ask" }>;

// A thread that asks while its PR is ready has a line of each kind.
const lineKey = (line: ForkNeedsYouCardLine) => `${line.kind}:${scopedThreadKey(line.threadRef)}`;

export function ForkNeedsYouCard(props: {
  readonly card: PlacedForkNeedsYouCard;
  /** The conversation the card sits in, which a thread opens beside. */
  readonly hostRef: ScopedThreadRef | null;
}) {
  const { card } = props;
  const asks = card.lines.filter((line): line is AskLine => line.kind === "ask");
  // The owner's pick (null: folded by hand); until then, or once it is answered, the oldest ask.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const oldest = asks[0] === undefined ? null : lineKey(asks[0]);
  const open =
    chosen === undefined || (chosen !== null && !asks.some((line) => lineKey(line) === chosen))
      ? oldest
      : chosen;
  const nowMs = useRelativeTimeTick(60_000);
  const messages = useMessages();
  const { linesMerge, aside } = useMergeAll(card.mergeAll);
  return (
    <ForkMergeCardView
      kind="needs-you"
      // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
      title={`${card.lines.length} need you`}
      aside={aside}
      lines={card.lines.map((line) => {
        const key = lineKey(line);
        if (line.kind === "ready") {
          // The card holds the PR as its own ready card would, should checks run again.
          recordReadyCardShown(line.pr.url);
          return (
            <MergeCardLine
              key={key}
              line={line}
              now={false}
              offersMerge={linesMerge}
              hostRef={props.hostRef}
              stacked
            />
          );
        }
        return (
          <AskLineItem
            key={key}
            line={line}
            open={open === key}
            onToggle={() => setChosen(open === key ? null : key)}
            waited={formatCompactRelativeTime(line.since, messages, nowMs) || null}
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
        stacked
      />
      {props.open && thread !== null ? (
        <ForkNeedsYouRequestView request={request}>
          <ForkAnswering>
            {request === "question" ? (
              <ThreadQuestion
                thread={thread}
                hostRef={props.hostRef}
                requestId={requestId}
                inStack
              />
            ) : (
              <ThreadApproval thread={thread} requestId={requestId} inStack />
            )}
          </ForkAnswering>
        </ForkNeedsYouRequestView>
      ) : null}
    </>
  );
}
