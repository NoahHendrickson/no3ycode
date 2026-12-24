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
import {
  forkAllReady,
  forkMergeAllGate,
  forkMergeRequestOf,
} from "@t3tools/client-runtime/fork-merge-requests";
import type {
  ForkMergeCardLine,
  PlacedForkMergeCard,
} from "@t3tools/client-runtime/fork-timeline-cards";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { type ReactNode, useState } from "react";

import { useQuietThreadShell } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";

import { ThreadMark, useForkThreadRowStatus, useOpenThreadBeside } from "./ForkThreadLaunchCards";
import { ForkLinkPullRequestChip, ForkMergeRequestChip } from "./ForkThreadReadyToMerge";
import {
  recordReadyCardShown,
  useMergeSent,
  useOffersMerge,
  useOffersMergeAll,
  useSendMerges,
} from "./mergeRequests";
import { ForkMergeAllChipView, ForkMergeCardLineView, ForkMergeCardView } from "./threadCardViews";

export function ForkMergeCard(props: {
  readonly card: PlacedForkMergeCard;
  /** The conversation the card sits in, which a thread opens beside. */
  readonly hostRef: ScopedThreadRef | null;
}) {
  const { card } = props;
  const { title, aside, finished, now } = forkMergeCardProgress(card);
  const [open, setOpen] = useState(false);
  const ready = useMergeAll(card.kind === "ready" ? card.lines : null);
  // The card holds these PRs as their own ready cards would, should checks run again.
  if (card.kind === "ready") for (const line of card.lines) recordReadyCardShown(line.pr.url);
  const lines =
    finished !== null && !open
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
      kind={finished ?? card.kind}
      title={title}
      aside={card.kind === "ready" ? ready.aside : aside}
      lines={lines}
      onToggle={finished !== null ? () => setOpen((value) => !value) : undefined}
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
  /** Its caret there, when next steps open under it. */
  readonly toggle?: ReactNode;
  /** Those stand open in place of its own Merge PR. Not `offersMerge` at false, which would put off
      the merge check and leave the row without its button for a moment when they fold. */
  readonly stepsOpen?: boolean;
}) {
  const { threadRef, pr, stage } = props.line;
  const thread = useQuietThreadShell(threadRef);
  const link = thread?.pullRequests.find((candidate) => candidate.url === pr.url) ?? null;
  const threadKey = scopedThreadKey(threadRef);
  const status = useForkThreadRowStatus(thread, threadKey)?.topStatus ?? null;
  const openThread = useOpenThreadBeside(props.hostRef, threadRef);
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
        <ForkLinkPullRequestChip
          threadRef={threadRef}
          projectId={projectId}
          branch={thread?.branch ?? null}
          pr={pr}
          link={link}
          onOpenThread={openThread}
        />
      }
      title={thread?.title ?? `#${pr.number}`}
      stage={forkMergeStageLabel(stage)}
      action={
        offersMerge && props.stepsOpen !== true ? (
          <ForkMergeRequestChip
            request={forkMergeRequestOf(props.line)}
            projectId={projectId}
            holds={false}
          />
        ) : null
      }
      tone={forkMergeLineTone(stage, props.now)}
      onOpenThread={openThread}
      stacked={props.stacked}
      toggle={props.toggle}
    />
  );
}

/** Merge all over ready lines (null: none to merge together), and whether each line offers its
    own Merge PR instead (forkMergeAllGate). Their PRs share one project (forkMergeCards), the
    first's. */
export function useMergeAll(lines: ReadonlyArray<ForkMergeCardLine> | null): {
  readonly linesMerge: boolean;
  readonly aside: ReactNode;
} {
  const first = lines?.[0]?.threadRef ?? null;
  const projectId = useQuietThreadShell(first)?.projectId ?? null;
  const offersAll = useOffersMergeAll(
    first?.environmentId ?? null,
    projectId,
    forkAllReady(lines) ? lines.map((line) => line.pr) : [],
  );
  const { enabled, linesMerge } = forkMergeAllGate(lines, offersAll);
  return {
    linesMerge,
    aside:
      lines === null ? null : <MergeAll lines={lines} projectId={projectId} enabled={enabled} />,
  };
}

/** Merge all, in the lines' order: the first thread merges now, each later one once the PR
    before it has merged. The owner's click is the approval, as Merge PR's is. */
function MergeAll(props: {
  readonly lines: ReadonlyArray<ForkMergeCardLine>;
  readonly projectId: ProjectId | null;
  readonly enabled: boolean;
}) {
  const requests = props.lines.map(forkMergeRequestOf);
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
