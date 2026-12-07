/**
 * A launched thread's PR, ready to merge, acted on from the conversation that started it — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. A one-line card in place of the thread's
 * row: the composer's PR chip, the PR's title, the thread, and a merge chip that asks the owning
 * thread to merge (it checks once more first).
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { MergeRequest } from "@t3tools/client-runtime/fork-merge-requests";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ReactNode } from "react";
import {
  AuthOrchestrationOperateScope,
  type ProjectId,
  type ThreadPullRequestLink,
} from "@t3tools/contracts";

import { useThreadDisplayedPullRequest } from "~/components/ThreadStatusIndicators";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { useEnvironmentScope } from "~/state/session";

import { ThreadPullRequestChip } from "../ComposerPullRequestChip";
import { useMergeSent, useOffersMerge, useSendMerges } from "./mergeRequests";
import { ForkMergeRequestChipView, ForkThreadReadyToMergeView } from "./threadCardViews";

/** `link`, the thread's current PR, which has read ready (readyCardLink); `ready` while it still
    does, else Merge waits as its chip shows why. The owner's click on Merge is the approval; the
    thread that owns the PR does the merge, and like the PR list's Merge the card leaves a stacked
    PR to its PR page. */
export function ForkThreadReadyToMerge(props: {
  readonly thread: EnvironmentThreadShell;
  readonly link: ThreadPullRequestLink;
  readonly ready: boolean;
  /** The thread as its row would draw it. */
  readonly view: {
    readonly mark: ReactNode;
    readonly title: string;
    readonly statusLabel: string | null;
    readonly error: string | null;
    readonly activity: string | null;
    readonly onOpenThread: () => void;
  };
}) {
  const { thread, link, view } = props;
  const { environmentId } = thread;
  const threadRef = scopeThreadRef(environmentId, thread.id);
  const offersMerge = useOffersMerge(environmentId, thread.projectId, link);
  return (
    <ForkThreadReadyToMergeView
      pullRequestChip={
        <ForkLinkPullRequestChip thread={thread} link={link} onOpenThread={view.onOpenThread} />
      }
      title={link.snapshot?.title ?? thread.title}
      mark={view.mark}
      threadTitle={view.title}
      statusLabel={view.statusLabel}
      note={view.error ?? view.activity}
      mergeChip={
        offersMerge ? (
          <ForkMergeRequestChip
            request={{ threadRef, link, latestRunId: thread.latestRun?.runId ?? null }}
            projectId={thread.projectId}
            holds={!props.ready}
          />
        ) : null
      }
      onOpenThread={view.onOpenThread}
    />
  );
}

/** One PR of a thread as the composer's own chip, scoped to that PR alone: with the thread's other
    PRs the badge would read as a stack or "+N". */
export function ForkLinkPullRequestChip(props: {
  readonly thread: EnvironmentThreadShell;
  readonly link: ThreadPullRequestLink;
  readonly onOpenThread: () => void;
}) {
  const { thread, link } = props;
  const { environmentId } = thread;
  const onlyLink = [link];
  const pr = useThreadDisplayedPullRequest(environmentId, {
    projectId: thread.projectId,
    pullRequests: onlyLink,
    linkedPullRequest: null,
    branchPullRequest: null,
  });
  const openPrLink = useOpenPrLink(scopeThreadRef(environmentId, thread.id));
  return (
    <ThreadPullRequestChip
      pr={{ ...pr, currentLink: link, number: link.number, url: link.url }}
      environmentId={environmentId}
      projectId={thread.projectId}
      pullRequests={onlyLink}
      onOpenList={props.onOpenThread}
      onOpenPullRequest={(event, targetUrl) => openPrLink(event, targetUrl ?? link.url)}
    />
  );
}

/** Merge PR for `request`, held while the PR is not ready (`holds`) or this viewer may not ask. */
export function ForkMergeRequestChip(props: {
  readonly request: MergeRequest;
  readonly projectId: ProjectId | null;
  readonly holds: boolean;
}) {
  const { environmentId } = props.request.threadRef;
  const canSend = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const send = useSendMerges(environmentId, props.projectId);
  return (
    <MergeRequestChip
      request={props.request}
      disabled={!canSend || props.holds}
      onSend={() => send([props.request])}
    />
  );
}

/** Merge PR, sent once: it holds "Sent to thread" until the thread picks the message up, on a
    remounted row too, and a failed send offers it again. */
export function MergeRequestChip(props: {
  readonly request: MergeRequest;
  readonly disabled: boolean;
  readonly onSend: () => Promise<void>;
}) {
  const sent = useMergeSent([props.request]);
  return (
    <ForkMergeRequestChipView
      sent={sent}
      disabled={props.disabled}
      onClick={() => void props.onSend()}
    />
  );
}
