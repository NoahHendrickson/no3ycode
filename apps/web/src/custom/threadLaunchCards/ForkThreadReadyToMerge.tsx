/**
 * A launched thread's PR, ready to merge, acted on from the conversation that started it — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. A one-line card in place of the thread's
 * row: the composer's PR chip, the PR's title, the thread, and a merge chip that asks the owning
 * thread to merge (it checks once more first).
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { MergeRequest } from "@t3tools/client-runtime/fork-merge-requests";
import type { SyncedPullRequestLink } from "@t3tools/client-runtime/fork-thread-row-live-state";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";

import { useThreadDisplayedPullRequest } from "~/components/ThreadStatusIndicators";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { useEnvironmentScope } from "~/state/session";

import { ThreadPullRequestChip } from "../ComposerPullRequestChip";
import { useMergeSent, useOffersMerge, useSendMerges } from "./mergeRequests";
import {
  ForkMergeRequestChipView,
  type ForkThreadRowDisplay,
  ForkThreadReadyToMergeView,
  type ThreadPullRequestLineProps,
} from "./threadCardViews";

/** A thread and its PR as the ready-to-merge card and a merged line both show them. */
export function linkedPullRequestLine(
  thread: EnvironmentThreadShell,
  link: SyncedPullRequestLink,
  view: ForkThreadRowDisplay,
): Omit<ThreadPullRequestLineProps, "note"> {
  return {
    pullRequestChip: (
      <ForkLinkPullRequestChip
        threadRef={scopeThreadRef(thread.environmentId, thread.id)}
        projectId={thread.projectId}
        branch={thread.branch}
        pr={link}
        link={link}
        onOpenThread={view.onOpenThread}
      />
    ),
    title: link.snapshot.title,
    mark: view.mark,
    threadTitle: view.title,
    machine: view.machine,
    statusLabel: view.statusLabel,
    onOpenThread: view.onOpenThread,
  };
}

/** `link`, the thread's current PR, which has read ready (readyCardLink); `ready` while it still
    does, else Merge waits as its chip shows why, or gives way to what the thread is up to. The owner's click on Merge is the approval; the
    thread that owns the PR does the merge, and like the PR list's Merge the card leaves a stacked
    PR to its PR page. */
export function ForkThreadReadyToMerge(props: {
  readonly thread: EnvironmentThreadShell;
  readonly link: SyncedPullRequestLink;
  readonly ready: boolean;
  readonly view: ForkThreadRowDisplay;
}) {
  const { thread, link, view } = props;
  const { environmentId } = thread;
  const threadRef = scopeThreadRef(environmentId, thread.id);
  const offersMerge = useOffersMerge(environmentId, thread.projectId, link);
  const note = view.error ?? view.activity;
  return (
    <ForkThreadReadyToMergeView
      {...linkedPullRequestLine(thread, link, view)}
      note={note}
      mergeChip={
        // A held Merge gives way to the note that says why.
        offersMerge && (props.ready || note === null) ? (
          <ForkMergeRequestChip
            request={{ threadRef, link, latestRunId: thread.latestRun?.runId ?? null }}
            projectId={thread.projectId}
            holds={!props.ready}
          />
        ) : null
      }
    />
  );
}

/** One PR of a thread as the composer's own chip, scoped to that PR alone: with the thread's other
    PRs the badge would read as a stack or "+N". Neutral once the thread no longer holds the PR's
    link. */
export function ForkLinkPullRequestChip(props: {
  readonly threadRef: ScopedThreadRef;
  /** Null once the thread is gone. */
  readonly projectId: ProjectId | null;
  readonly branch: string | null;
  readonly pr: Pick<ThreadPullRequestLink, "number" | "url">;
  readonly link: ThreadPullRequestLink | null;
  readonly onOpenThread: () => void;
}) {
  const { threadRef, projectId, link } = props;
  const { number, url } = props.pr;
  const { environmentId } = threadRef;
  const onlyLink = link === null ? [] : [link];
  const pr = useThreadDisplayedPullRequest(
    environmentId,
    projectId === null
      ? null
      : {
          projectId,
          branch: props.branch,
          pullRequests: onlyLink,
          linkedPullRequest: null,
          branchPullRequest: null,
        },
  );
  const openPrLink = useOpenPrLink(threadRef);
  return (
    <ThreadPullRequestChip
      pr={{ ...pr, currentLink: link, number, url }}
      environmentId={environmentId}
      projectId={projectId}
      pullRequests={onlyLink}
      onOpenList={props.onOpenThread}
      onOpenPullRequest={(event, targetUrl) => openPrLink(event, targetUrl ?? url)}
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
