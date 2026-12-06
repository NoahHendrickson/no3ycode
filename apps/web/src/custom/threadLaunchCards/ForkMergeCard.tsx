/**
 * Several of a conversation's PRs merging together, as one card — see
 * `.fork/customizations.yaml#fork-thread-launch-cards` (owner, 2026-12-05: "almost like a
 * checklist in a simple card"). Ready PRs offer Merge all, which tells each thread its turn; the
 * threads then wait on each other's PRs, and the card becomes the queue's checklist.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  forkMergeCardProgress,
  forkMergeLineTone,
  forkMergeStageLabel,
} from "@t3tools/client-runtime/fork-merge-cards";
import type { MergeRequest } from "@t3tools/client-runtime/fork-merge-requests";
import type {
  ForkMergeCardLine,
  PlacedForkMergeCard,
} from "@t3tools/client-runtime/fork-timeline-cards";
import {
  AuthOrchestrationOperateScope,
  type ProjectId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { type ReactNode, useState } from "react";

import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { useQuietThreadShell } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";

import { PullRequestRowChip, pullRequestLookOf } from "../ComposerPullRequestChip";
import { ThreadMark, useForkThreadRowStatus, useOpenThreadBeside } from "./ForkThreadLaunchCards";
import { ForkMergeRequestChip } from "./ForkThreadReadyToMerge";
import {
  recordReadyCardShown,
  useMergeSent,
  useOffersMerge,
  useOffersMergeAll,
  useSendMerges,
} from "./mergeRequests";
import { ForkMergeAllChipView, ForkMergeCardLineView, ForkMergeCardView } from "./threadCardViews";

const mergeRequestOf = (line: ForkMergeCardLine): MergeRequest => ({
  threadRef: line.threadRef,
  link: line.pr,
  latestRunId: line.latestRunId,
});

export function ForkMergeCard(props: {
  readonly card: PlacedForkMergeCard;
  /** The conversation the card sits in, which a thread opens beside. */
  readonly hostRef: ScopedThreadRef | null;
}) {
  const { card } = props;
  const { title, aside, done, now } = forkMergeCardProgress(card);
  const [open, setOpen] = useState(false);
  const ready = useMergeAll(card.kind === "ready" ? card.lines : null);
  // The card holds these PRs as their own ready cards would, should checks run again.
  if (card.kind === "ready") for (const line of card.lines) recordReadyCardShown(line.pr.url);
  const lines =
    done && !open
      ? null
      : card.lines.map((line) => (
          <MergeCardLine
            key={scopedThreadKey(line.threadRef)}
            line={line}
            now={line === now}
            offersMerge={ready.linesMerge}
            hostRef={props.hostRef}
          />
        ));
  return (
    <ForkMergeCardView
      kind={done ? "done" : card.kind}
      title={title}
      aside={card.kind === "ready" ? ready.aside : aside}
      lines={lines}
      onToggle={done ? () => setOpen((value) => !value) : undefined}
    />
  );
}

export function MergeCardLine(props: {
  readonly line: ForkMergeCardLine;
  readonly now: boolean;
  /** The card lets a ready line offer its own Merge. */
  readonly offersMerge: boolean;
  readonly hostRef: ScopedThreadRef | null;
  /** In the "needs you" card (ForkMergeCardLineView's `stacked`). */
  readonly stacked?: boolean;
}) {
  const { threadRef, pr, stage } = props.line;
  const thread = useQuietThreadShell(threadRef);
  const link = thread?.pullRequests.find((candidate) => candidate.url === pr.url) ?? null;
  const threadKey = scopedThreadKey(threadRef);
  const status = useForkThreadRowStatus(thread, threadKey)?.topStatus ?? null;
  const openThread = useOpenThreadBeside(props.hostRef, threadRef);
  const openPrLink = useOpenPrLink(threadRef);
  const openPr = (event: Parameters<typeof openPrLink>[0]) => openPrLink(event, pr.url);
  const projectId = thread?.projectId ?? null;
  // A ready line's own Merge PR, offered as the ready-to-merge card offers its own.
  const offersMerge = useOffersMerge(
    threadRef.environmentId,
    projectId,
    props.offersMerge && stage.kind === "ready" ? link : null,
  );
  return (
    <ForkMergeCardLineView
      mark={
        thread === null ? null : <ThreadMark thread={thread} status={status} seed={threadKey} />
      }
      chip={
        <PullRequestRowChip
          number={pr.number}
          prTitle={link?.snapshot?.title ?? null}
          {...pullRequestLookOf(link?.snapshot ?? null)}
          onClick={openPr}
          onAuxClick={openPr}
        />
      }
      title={thread?.title ?? `#${pr.number}`}
      stage={forkMergeStageLabel(stage)}
      action={
        offersMerge ? (
          <ForkMergeRequestChip
            request={mergeRequestOf(props.line)}
            projectId={projectId}
            holds={false}
          />
        ) : null
      }
      tone={forkMergeLineTone(stage, props.now)}
      onOpenThread={openThread}
      stacked={props.stacked}
    />
  );
}

/** Merge all over ready lines (null: none to merge together), and whether each line offers its
    own Merge PR instead: whenever Merge all cannot go, so a thread at work or a queue never leaves
    a ready PR with nothing to click. Their PRs share one project (forkMergeCards), the first's. */
export function useMergeAll(lines: ReadonlyArray<ForkMergeCardLine> | null): {
  readonly linesMerge: boolean;
  readonly aside: ReactNode;
} {
  const first = lines?.[0]?.threadRef ?? null;
  const projectId = useQuietThreadShell(first)?.projectId ?? null;
  const allReady = lines !== null && lines.every((line) => line.stage.kind === "ready");
  const offersAll = useOffersMergeAll(
    first?.environmentId ?? null,
    projectId,
    allReady ? lines.map((line) => line.pr) : [],
  );
  return {
    linesMerge: !allReady || offersAll === false,
    aside:
      lines === null ? null : (
        <MergeAll lines={lines} projectId={projectId} enabled={allReady && offersAll === true} />
      ),
  };
}

/** Merge all, in the lines' order: the first thread merges now, each later one once the PR
    before it has merged. The owner's click is the approval, as Merge PR's is. */
function MergeAll(props: {
  readonly lines: ReadonlyArray<ForkMergeCardLine>;
  readonly projectId: ProjectId | null;
  readonly enabled: boolean;
}) {
  const requests = props.lines.map(mergeRequestOf);
  const { environmentId } = requests[0]!.threadRef;
  const canSend = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const sent = useMergeSent(requests);
  const send = useSendMerges(environmentId, props.projectId);
  return (
    <ForkMergeAllChipView
      sent={sent}
      disabled={!canSend || !props.enabled}
      onClick={() => void send(requests)}
    />
  );
}
