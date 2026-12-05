/**
 * Several of a conversation's PRs merging together, as one card — see
 * `.fork/customizations.yaml#fork-thread-launch-cards` (owner, 2026-12-05: "almost like a
 * checklist in a simple card"). Ready PRs offer Merge all, which tells each thread its turn; the
 * threads then wait on each other's PRs, and the card becomes the queue's checklist.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ForkMergeStage } from "@t3tools/client-runtime/fork-merge-cards";
import {
  threadMergeAfterRequestText,
  threadMergeRequestText,
} from "@t3tools/client-runtime/fork-thread-launches";
import { AuthOrchestrationOperateScope, type ScopedThreadRef } from "@t3tools/contracts";
import { useState } from "react";

import { usePullRequestDefaultMergeMethodResolver } from "~/components/pullRequest/usePullRequestActions";
import { toastManager } from "~/components/ui/toast";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { readThreadShell, useQuietThreadShell } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { useUiStateStore } from "~/uiStateStore";

import { PullRequestRowChip, pullRequestLookOf } from "../ComposerPullRequestChip";
import { useTellThread } from "../useTellThread";
import type { ForkMergeCardLine, PlacedForkMergeCard } from "./forkMergeCards";
import { ThreadMark, useForkThreadRowStatus, useOpenThreadBeside } from "./ForkThreadLaunchCards";
import {
  clearMergeSent,
  markMergeSent,
  mergeSentKey,
  useSentMerges,
} from "./ForkThreadReadyToMerge";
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

function cardTitle(card: PlacedForkMergeCard, done: boolean): string {
  const into = card.base === null ? "" : ` into ${card.base}`;
  if (card.kind === "ready") return `${card.lines.length} ready to merge${into}`;
  return done ? `Merged ${card.lines.length} PRs${into}` : `Merging${into}`;
}
/* oxlint-enable t3code/no-untranslated-copy */

function lineTone(stage: ForkMergeStage, now: boolean): ForkMergeLineTone {
  if (stage.kind === "merged") return "done";
  if (stage.kind === "closed" || stage.kind === "checks-failing" || stage.kind === "conflicts") {
    return "failed";
  }
  return now ? "now" : "later";
}

export function ForkMergeCard(props: {
  readonly card: PlacedForkMergeCard;
  /** The conversation the card sits in, which a thread opens beside. */
  readonly hostRef: ScopedThreadRef | null;
}) {
  const { card } = props;
  const merged = card.lines.filter((line) => line.stage.kind === "merged").length;
  const done = card.kind === "queue" && merged === card.lines.length;
  const [open, setOpen] = useState(false);
  // The queue's first PR not yet merged is the one under way.
  const now =
    card.kind === "queue" ? card.lines.find((line) => line.stage.kind !== "merged") : null;
  const lines =
    done && !open
      ? null
      : card.lines.map((line) => (
          <MergeCardLine
            key={scopedThreadKey(line.threadRef)}
            line={line}
            now={line === now}
            hostRef={props.hostRef}
          />
        ));
  return (
    <ForkMergeCardView
      kind={done ? "done" : card.kind}
      title={cardTitle(card, done)}
      aside={
        card.kind === "ready" ? (
          <MergeAll card={card} />
        ) : done ? null : (
          `${merged} of ${card.lines.length} merged`
        )
      }
      lines={lines}
      onToggle={done ? () => setOpen((value) => !value) : undefined}
    />
  );
}

function MergeCardLine(props: {
  readonly line: ForkMergeCardLine;
  readonly now: boolean;
  readonly hostRef: ScopedThreadRef | null;
}) {
  const { threadRef, link, stage } = props.line;
  const thread = useQuietThreadShell(threadRef);
  const threadKey = scopedThreadKey(threadRef);
  const status = useForkThreadRowStatus(thread, threadKey)?.topStatus ?? null;
  const openThread = useOpenThreadBeside(props.hostRef, threadRef);
  const openPrLink = useOpenPrLink(threadRef);
  const openPr = (event: Parameters<typeof openPrLink>[0]) => openPrLink(event, link.url);
  return (
    <ForkMergeCardLineView
      mark={
        thread === null ? null : <ThreadMark thread={thread} status={status} seed={threadKey} />
      }
      chip={
        <PullRequestRowChip
          number={link.number}
          prTitle={link.snapshot?.title ?? null}
          {...pullRequestLookOf(link.snapshot)}
          onClick={openPr}
          onAuxClick={openPr}
        />
      }
      title={thread?.title ?? `#${link.number}`}
      stage={stageLabel(stage)}
      tone={lineTone(stage, props.now)}
      onOpenThread={openThread}
    />
  );
}

/** Merge all, in the card's order: the first thread merges now, each later one once the PR
    before it has merged. The owner's click is the approval, as Merge PR's is. */
function MergeAll(props: { readonly card: PlacedForkMergeCard }) {
  const { lines } = props.card;
  const first = lines[0]!.threadRef;
  const tellThread = useTellThread();
  const canSend = useEnvironmentScope(first.environmentId, AuthOrchestrationOperateScope);
  const firstThread = useQuietThreadShell(first);
  const resolveProjectDefault = usePullRequestDefaultMergeMethodResolver(
    first.environmentId,
    firstThread?.projectId ?? null,
  );
  const sentKeys = lines.map((line) => ({
    key: mergeSentKey(line.threadRef, line.link.url),
    latestRunId: readThreadShell(line.threadRef)?.latestRun?.runId ?? null,
  }));
  const sent = useSentMerges((state) =>
    sentKeys.some(
      ({ key, latestRunId }) => key in state.sentAt && state.sentAt[key] === latestRunId,
    ),
  );
  const send = async () => {
    const method = resolveProjectDefault() ?? useUiStateStore.getState().pullRequestMergeMethod;
    // In order, stopping at a failed send: a later thread would wait on a PR nobody merges.
    for (const [index, line] of lines.entries()) {
      const { key, latestRunId } = sentKeys[index]!;
      markMergeSent(key, latestRunId);
      const before = index === 0 ? null : lines[index - 1]!.link;
      const text =
        before === null
          ? threadMergeRequestText(line.link, method)
          : threadMergeAfterRequestText(line.link, before, method);
      if (await tellThread(line.threadRef, text)) continue;
      clearMergeSent(key);
      toastManager.add({
        type: "error",
        // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
        title: `Could not send the merge for #${line.link.number}`,
        // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
        description: "The PRs after it were not sent either. Try again, or ask the threads.",
      });
      return;
    }
  };
  return (
    <ForkMergeAllChipView
      sent={sent}
      disabled={!canSend || lines.some((line) => line.stage.kind !== "ready")}
      onClick={() => void send()}
    />
  );
}
