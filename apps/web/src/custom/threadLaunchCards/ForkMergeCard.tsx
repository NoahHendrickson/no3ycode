/**
 * Several of a conversation's PRs merging together, as one card — see
 * `.fork/customizations.yaml#fork-thread-launch-cards` (owner, 2026-12-05: "almost like a
 * checklist in a simple card"). Ready PRs offer Merge all, which tells each thread its turn; the
 * threads then wait on each other's PRs, and the card becomes the queue's checklist.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ForkMergeStage } from "@t3tools/client-runtime/fork-merge-cards";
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
import type { ForkMergeCardLine, PlacedForkMergeCard } from "./forkMergeCards";
import { ThreadMark, useForkThreadRowStatus, useOpenThreadBeside } from "./ForkThreadLaunchCards";
import { ForkMergeRequestChip } from "./ForkThreadReadyToMerge";
import {
  type MergeRequest,
  recordReadyCardShown,
  useMergeSent,
  useOffersMerge,
  useOffersMergeAll,
  useSendMerges,
} from "./mergeRequests";
import {
  ForkMergeAllChipView,
  ForkMergeCardLineView,
  ForkMergeCardView,
  type ForkMergeLineTone,
} from "./threadCardViews";

/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
function stageLabel(stage: ForkMergeStage): string {
  switch (stage.kind) {
    case "merged":
      return "Merged";
    case "closed":
      return "Closed";
    case "after":
      return `After #${stage.number}`;
    case "checks-failing":
      return "Checks failing";
    case "conflicts":
      return "Conflicts";
    case "working":
      return "Working";
    case "checks-running":
      return "Checks running";
    case "ready":
      return "Ready";
    case "open":
      return "Open";
  }
}

function cardTitle(card: PlacedForkMergeCard, done: boolean, merged: number): string {
  const into = card.base === null ? "" : ` into ${card.base}`;
  const count = card.lines.length;
  if (card.kind === "ready") return `${count} ready to merge${into}`;
  if (!done) return `Merging${into}`;
  return merged === count
    ? `Merged ${count} PRs${into}`
    : `Merged ${merged} of ${count} PRs${into}`;
}
/* oxlint-enable t3code/no-untranslated-copy */

const settled = (stage: ForkMergeStage) => stage.kind === "merged" || stage.kind === "closed";

function lineTone(stage: ForkMergeStage, now: boolean): ForkMergeLineTone {
  if (stage.kind === "merged") return "done";
  if (stage.kind === "closed" || stage.kind === "checks-failing" || stage.kind === "conflicts") {
    return "failed";
  }
  return now ? "now" : "later";
}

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
  const merged = card.lines.filter((line) => line.stage.kind === "merged").length;
  const done = card.kind === "queue" && card.lines.every((line) => settled(line.stage));
  const [open, setOpen] = useState(false);
  // The queue's first PR still to merge is the one under way.
  const now = card.kind === "queue" ? card.lines.find((line) => !settled(line.stage)) : null;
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
      title={cardTitle(card, done, merged)}
      aside={
        card.kind === "ready"
          ? ready.aside
          : done
            ? null
            : `${merged} of ${card.lines.length} merged`
      }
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
      stage={stageLabel(stage)}
      action={
        offersMerge ? (
          <ForkMergeRequestChip
            request={mergeRequestOf(props.line)}
            projectId={projectId}
            holds={false}
          />
        ) : null
      }
      tone={lineTone(stage, props.now)}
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
