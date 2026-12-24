/**
 * Everything in a conversation waiting on the owner at once, as one card — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. Asks come oldest first, each answered in
 * place under its line, then ready PRs. The next steps about a thread open under its line too.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  type ForkNeedsYouCardLine,
  forkNeedsYouLineKey,
  forkNeedsYouOpenLine,
  type ForkThreadOffer,
  type PlacedForkNeedsYouCard,
} from "@t3tools/client-runtime/fork-timeline-cards";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useMessages } from "gt-react";
import { Fragment, useState } from "react";

import { useQuietThreadShell } from "~/state/entities";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";

import { ForkNextStepsCard } from "../nextSteps/ForkNextSteps";
import { useRelativeTimeTick } from "../scheduled/useRelativeTimeTick";
import { ForkAnswering } from "./ForkAnswering";
import { MergeCardLine, useMergeAll } from "./ForkMergeCard";
import { ThreadMark, useForkThreadRowStatus, useOpenThreadBeside } from "./ForkThreadLaunchCards";
import { ThreadApproval, ThreadQuestion } from "./ForkThreadRequestCard";
import { recordReadyCardShown } from "./mergeRequests";
import {
  ForkMergeCardLineView,
  ForkMergeCardView,
  ForkNeedsYouSectionView,
  ForkNeedsYouToggleView,
} from "./threadCardViews";

type AskLine = Extract<ForkNeedsYouCardLine, { kind: "ask" }>;

export function ForkNeedsYouCard(props: {
  readonly card: PlacedForkNeedsYouCard;
  /** The conversation the card sits in, which a thread opens beside. */
  readonly hostRef: ScopedThreadRef | null;
}) {
  const { card } = props;
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const openKey = forkNeedsYouOpenLine(card.lines, chosen);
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
        const key = forkNeedsYouLineKey(line);
        const open = openKey === key;
        const onToggle = () => setChosen(open ? null : key);
        if (line.kind === "ready") {
          // The card holds the PR as its own ready card would, should checks run again.
          recordReadyCardShown(line.pr.url);
          return (
            <Fragment key={key}>
              <MergeCardLine
                line={line}
                now={false}
                offersMerge={linesMerge}
                stepsOpen={open}
                hostRef={props.hostRef}
                stacked
                toggle={
                  line.offers.length === 0 ? null : (
                    <ForkNeedsYouToggleView opens="steps" open={open} onClick={onToggle} />
                  )
                }
              />
              {open ? <LineSteps offers={line.offers} /> : null}
            </Fragment>
          );
        }
        return (
          <AskLineItem
            key={key}
            line={line}
            open={open}
            onToggle={onToggle}
            waited={formatCompactRelativeTime(line.since, messages, nowMs) || null}
            hostRef={props.hostRef}
          />
        );
      })}
    />
  );
}

/** The next steps about a line's thread. */
function LineSteps(props: { readonly offers: ReadonlyArray<ForkThreadOffer> }) {
  return props.offers.map(({ threadRef, offer }) => (
    <ForkNeedsYouSectionView key={offer.id} section="steps">
      <ForkNextStepsCard
        offer={offer}
        threadRef={threadRef}
        dismissible
        className="rounded-none border-0"
      />
    </ForkNeedsYouSectionView>
  ));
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
          <ForkNeedsYouToggleView opens={request} open={props.open} onClick={props.onToggle} />
        }
        tone="now"
        onOpenThread={openThread}
        stacked
      />
      {props.open && thread !== null ? (
        <ForkNeedsYouSectionView section={request}>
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
        </ForkNeedsYouSectionView>
      ) : null}
      {props.open ? <LineSteps offers={props.line.offers} /> : null}
    </>
  );
}
