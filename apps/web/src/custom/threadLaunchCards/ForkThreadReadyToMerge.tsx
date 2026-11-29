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
import { AuthOrchestrationOperateScope, type ThreadPullRequestLink } from "@t3tools/contracts";
import { type ReactNode, useState } from "react";

import { ComposerControl } from "~/components/chat/ComposerControl";
import { usePullRequestDefaultMergeMethodResolver } from "~/components/pullRequest/usePullRequestActions";
import { useThreadDisplayedPullRequest } from "~/components/ThreadStatusIndicators";
import { toastManager } from "~/components/ui/toast";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { useEnvironmentScope } from "~/state/session";
import { useUiStateStore } from "~/uiStateStore";

import { useTellThread } from "../useTellThread";
import { ThreadPullRequestChip } from "../ComposerPullRequestChip";
import { CheckIcon, GitMergeIcon } from "../icons/lucide-hugeicons";
import { useThreadAutoMerge } from "../threadAutoMerge";
import { FORK_THREAD_CARD_SURFACE } from "./ForkThreadRequestCard";
import { threadMergeRequestText } from "./threadLaunch.logic";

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
          pullRequests={onlyLink}
          onOpenList={props.onOpenThread}
          onOpenPullRequest={(event, targetUrl) => openPrLink(event, targetUrl ?? link.url)}
        />
      }
      mergeChip={
        offersMerge ? (
          <ForkMergeRequestChip
            // A fresh chip each time readiness flips: a sent merge the thread then declined offers
            // Merge PR again once the PR reads ready.
            key={`${link.url}:${props.ready}`}
            disabled={!canSend || !props.ready}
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

/** @public — the card as drawn: the PR's chip, Merge PR when the card offers it, Go to thread. */
export function ForkThreadReadyToMergeView(props: {
  readonly pullRequestChip: ReactNode;
  readonly mergeChip: ReactNode;
  readonly onOpenThread: () => void;
}) {
  return (
    <div className={`${FORK_THREAD_CARD_SURFACE} w-fit max-w-xl px-3 py-2.5`}>
      <div
        className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5"
        data-fork-thread-ready-to-merge=""
      >
        {props.pullRequestChip}
        {props.mergeChip}
        <ComposerControl
          size="xs"
          data-fork-composer-status-chip="outline"
          onClick={props.onOpenThread}
        >
          {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
          Go to thread
        </ComposerControl>
      </div>
    </div>
  );
}

/** Merge PR, sent once: it holds "Sent to thread" until the thread picks the message up (the PR
    stops reading ready while it runs, which resets the chip), and only a failed send offers it again. */
export function ForkMergeRequestChip(props: {
  readonly disabled: boolean;
  readonly onSend: () => Promise<boolean>;
}) {
  const [sent, setSent] = useState(false);
  const send = async () => {
    setSent(true);
    if (await props.onSend()) return;
    setSent(false);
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

/** @public — Merge PR as drawn: once sent it holds on "Sent to thread". */
export function ForkMergeRequestChipView(props: {
  readonly sent: boolean;
  readonly disabled: boolean;
  readonly onClick: () => void;
}) {
  const { sent } = props;
  return (
    <ComposerControl
      size="xs"
      data-fork-composer-status-chip="merge"
      disabled={props.disabled || sent}
      onClick={props.onClick}
    >
      {sent ? <CheckIcon aria-hidden /> : <GitMergeIcon aria-hidden />}
      {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
      {sent ? "Sent to thread" : "Merge PR"}
    </ComposerControl>
  );
}
