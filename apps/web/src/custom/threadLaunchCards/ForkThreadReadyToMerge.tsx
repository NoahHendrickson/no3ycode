/**
 * A launched thread's PR, ready to merge, acted on from the conversation that started it — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. One slim line under the thread's row, made
 * of the composer's own controls: its PR chip, a merge chip that asks the owning thread to merge
 * (it checks once more first), and an outlined Go to thread chip.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  sourceControlClients,
  UNKNOWN_SOURCE_CONTROL_CLIENT,
} from "@t3tools/client-runtime/source-control-clients";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  AuthOrchestrationOperateScope,
  type RunId,
  type ScopedThreadRef,
  type ThreadPullRequestLink,
} from "@t3tools/contracts";

import { create } from "zustand";

import { usePullRequestDefaultMergeMethodResolver } from "~/components/pullRequest/usePullRequestActions";
import { useThreadDisplayedPullRequest } from "~/components/ThreadStatusIndicators";
import { toastManager } from "~/components/ui/toast";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { useEnvironmentScope } from "~/state/session";
import { useUiStateStore } from "~/uiStateStore";

import { useTellThread } from "../useTellThread";
import { ThreadPullRequestChip } from "../ComposerPullRequestChip";
import { useThreadAutoMerge } from "../threadAutoMerge";
import { threadMergeRequestText } from "@t3tools/client-runtime/fork-thread-launches";
import { ForkMergeRequestChipView, ForkThreadReadyToMergeView } from "./threadCardViews";

/** `link`, the thread's current PR, which has read ready (readyCardLink); `ready` while it still
    does, else Merge waits as its chip shows why. The owner's click on Merge is the approval; the
    thread that owns the PR does the merge, and like the PR list's Merge the card leaves a stacked
    PR to its PR page. */
export function ForkThreadReadyToMerge(props: {
  readonly thread: EnvironmentThreadShell;
  readonly link: ThreadPullRequestLink;
  readonly ready: boolean;
  readonly onOpenThread: () => void;
}) {
  const { thread, link } = props;
  const { environmentId } = thread;
  // Scoped to this PR alone: with the thread's other PRs the badge would read as a stack or "+N".
  const onlyLink = [link];
  const pr = useThreadDisplayedPullRequest(environmentId, {
    projectId: thread.projectId,
    pullRequests: onlyLink,
    linkedPullRequest: null,
    branchPullRequest: null,
  });
  const openPrLink = useOpenPrLink(scopeThreadRef(environmentId, thread.id));
  const tellThread = useTellThread();
  const canSend = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const resolveProjectDefault = usePullRequestDefaultMergeMethodResolver(
    environmentId,
    thread.projectId,
  );
  // Merge holds while the host is set to merge it on its own, as the composer's pill does.
  const autoMerge = useThreadAutoMerge(environmentId, thread.projectId, link);
  const host =
    sourceControlClients.findByChangeRequestUrl(link.url) ?? UNKNOWN_SOURCE_CONTROL_CLIENT;
  const offersMerge =
    autoMerge === null && link.stack === null && host.changeRequestActions.has("merge");
  return (
    <ForkThreadReadyToMergeView
      pullRequestChip={
        <ThreadPullRequestChip
          pr={{ ...pr, currentLink: link, number: link.number, url: link.url }}
          environmentId={environmentId}
          projectId={thread.projectId}
          pullRequests={onlyLink}
          onOpenList={props.onOpenThread}
          onOpenPullRequest={(event, targetUrl) => openPrLink(event, targetUrl ?? link.url)}
        />
      }
      mergeChip={
        offersMerge ? (
          <ForkMergeRequestChip
            disabled={!canSend || !props.ready}
            sentKey={mergeSentKey(scopeThreadRef(environmentId, thread.id), link.url)}
            latestRunId={thread.latestRun?.runId ?? null}
            onSend={() =>
              tellThread(
                scopeThreadRef(environmentId, thread.id),
                // The PR list's choice: the project default, else the method last used there.
                threadMergeRequestText(
                  link,
                  resolveProjectDefault() ?? useUiStateStore.getState().pullRequestMergeMethod,
                ),
              )
            }
          />
        ) : null
      }
      onOpenThread={props.onOpenThread}
    />
  );
}

/** A sent merge's key: the thread and the PR. */
export function mergeSentKey(threadRef: ScopedThreadRef, url: string): string {
  return `${threadRef.environmentId}:${threadRef.threadId}:${url}`;
}

/** Merges sent, by mergeSentKey, each with the thread's latest run when it was sent: outside the
    chip, since the conversation list remounts its rows. A merge card's Merge all marks them too. */
export const useSentMerges = create<{ readonly sentAt: Readonly<Record<string, RunId | null>> }>(
  () => ({
    sentAt: {},
  }),
);

export function markMergeSent(key: string, latestRunId: RunId | null): void {
  useSentMerges.setState((state) => ({ sentAt: { ...state.sentAt, [key]: latestRunId } }));
}

export function clearMergeSent(key: string): void {
  useSentMerges.setState((state) => ({
    sentAt: Object.fromEntries(Object.entries(state.sentAt).filter(([sent]) => sent !== key)),
  }));
}

/** Merge PR, sent once: it holds "Sent to thread" until the thread picks the message up (a new
    latest run), on a remounted row too, and a failed send offers it again. */
export function ForkMergeRequestChip(props: {
  readonly disabled: boolean;
  readonly sentKey: string;
  readonly latestRunId: RunId | null;
  readonly onSend: () => Promise<boolean>;
}) {
  const { sentKey, latestRunId } = props;
  const sent = useSentMerges(
    (state) => sentKey in state.sentAt && state.sentAt[sentKey] === latestRunId,
  );
  const send = async () => {
    // Marked before the send, so a row remounted while it is in flight holds too.
    markMergeSent(sentKey, latestRunId);
    if (await props.onSend()) return;
    clearMergeSent(sentKey);
    toastManager.add({
      type: "error",
      // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
      title: "Could not send the merge to the thread",
      // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
      description: "Try again, or open the thread and ask it there.",
    });
  };
  return (
    <ForkMergeRequestChipView sent={sent} disabled={props.disabled} onClick={() => void send()} />
  );
}
