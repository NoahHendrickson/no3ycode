/**
 * Asking launched threads to merge their PRs from the conversation — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The ready-to-merge card, a merge card's
 * lines and its Merge all share it: which PRs a ready card has shown, whether a PR can be merged
 * from here, the sending, and which merges were sent.
 */
import {
  threadMergeAfterRequestText,
  threadMergeRequestText,
} from "@t3tools/client-runtime/fork-thread-launches";
import {
  sourceControlClients,
  UNKNOWN_SOURCE_CONTROL_CLIENT,
} from "@t3tools/client-runtime/source-control-clients";
import type {
  EnvironmentId,
  ProjectId,
  PullRequestMergeMethod,
  RunId,
  ScopedThreadRef,
  ThreadPullRequestLink,
} from "@t3tools/contracts";
import { create } from "zustand";

import { usePullRequestDefaultMergeMethodResolver } from "~/components/pullRequest/usePullRequestActions";
import { toastManager } from "~/components/ui/toast";
import { useUiStateStore } from "~/uiStateStore";

import { useAutoMergeOnAny, useThreadAutoMerge } from "../threadAutoMerge";
import { useTellThread } from "../useTellThread";

/** PRs whose ready-to-merge card has shown, so a remounted row (or a card) keeps it. */
export const readyCardsShown = new Set<string>();

export function recordReadyCardShown(url: string): void {
  readyCardsShown.add(url);
}

/** A merge to ask a thread for, with the thread's latest run as it is sent: "Sent" holds until
    the thread picks the message up (a new latest run). */
export interface MergeRequest {
  readonly threadRef: ScopedThreadRef;
  readonly link: { readonly number: number; readonly url: string };
  readonly latestRunId: RunId | null;
}

/** Merges sent, each with its thread's latest run when sent: outside the chips, since the
    conversation list remounts its rows. */
const useSentMerges = create<{ readonly sentAt: Readonly<Record<string, RunId | null>> }>(() => ({
  sentAt: {},
}));

const sentKey = ({ threadRef, link }: MergeRequest) =>
  `${threadRef.environmentId}:${threadRef.threadId}:${link.url}`;

/** Whether a merge of any of `requests` was sent and its thread has not picked it up yet. */
export function useMergeSent(requests: ReadonlyArray<MergeRequest>): boolean {
  return useSentMerges((state) =>
    requests.some((request) => {
      const key = sentKey(request);
      return key in state.sentAt && state.sentAt[key] === request.latestRunId;
    }),
  );
}

const hostMerges = (link: Pick<ThreadPullRequestLink, "url">) =>
  (
    sourceControlClients.findByChangeRequestUrl(link.url) ?? UNKNOWN_SOURCE_CONTROL_CLIENT
  ).changeRequestActions.has("merge");

/** Whether the owner can ask for `link`'s merge from here: not stacked (its PR page merges it),
    the host merges, and the host is not set to merge it on its own (the composer's pill holds). */
export function useOffersMerge(
  environmentId: EnvironmentId,
  projectId: ProjectId | null,
  link: ThreadPullRequestLink | null,
): boolean {
  const autoMerge = useThreadAutoMerge(environmentId, projectId, link);
  return link !== null && autoMerge === null && link.stack === null && hostMerges(link);
}

/** useOffersMerge across one project's open, unstacked PRs, for Merge all: true or false once
    known, "unknown" while auto-merge has yet to answer. */
export function useOffersMergeAll(
  environmentId: EnvironmentId | null,
  projectId: ProjectId | null,
  links: ReadonlyArray<Pick<ThreadPullRequestLink, "host" | "repository" | "number" | "url">>,
): boolean | "unknown" {
  const autoMerge = useAutoMergeOnAny(environmentId, projectId, links);
  if (links.length === 0 || !links.every(hostMerges) || autoMerge === "on") return false;
  return autoMerge === "off" ? true : "unknown";
}

/** Asks threads of one project to merge, in order: the first now, each later one once the PR
    before it has merged. The owner's click is the approval; each thread checks once more first. */
export function useSendMerges(
  environmentId: EnvironmentId,
  projectId: ProjectId | null,
): (requests: ReadonlyArray<MergeRequest>) => Promise<void> {
  const tellThread = useTellThread();
  const resolveProjectDefault = usePullRequestDefaultMergeMethodResolver(environmentId, projectId);
  return (requests) =>
    sendMerges(
      requests,
      // The PR list's choice: the project default, else the method last used there.
      resolveProjectDefault() ?? useUiStateStore.getState().pullRequestMergeMethod,
      tellThread,
    );
}

/** useSendMerges' sending, marking each as sent first. Stops at a failed send, since a later
    thread would wait on a PR nobody merges. */
export async function sendMerges(
  requests: ReadonlyArray<MergeRequest>,
  method: PullRequestMergeMethod,
  tellThread: (threadRef: ScopedThreadRef, text: string) => Promise<boolean>,
): Promise<void> {
  for (const [index, request] of requests.entries()) {
    const key = sentKey(request);
    // Marked before the send, so a row remounted while it is in flight holds too.
    useSentMerges.setState((state) => ({
      sentAt: { ...state.sentAt, [key]: request.latestRunId },
    }));
    const before = index === 0 ? null : requests[index - 1]!.link;
    const text =
      before === null
        ? threadMergeRequestText(request.link, method)
        : threadMergeAfterRequestText(request.link, before, method);
    if (await tellThread(request.threadRef, text)) continue;
    useSentMerges.setState((state) => ({
      sentAt: Object.fromEntries(Object.entries(state.sentAt).filter(([sent]) => sent !== key)),
    }));
    /* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
    toastManager.add(
      requests.length === 1
        ? {
            type: "error",
            title: "Could not send the merge to the thread",
            description: "Try again, or open the thread and ask it there.",
          }
        : {
            type: "error",
            title: `Could not send the merge for #${request.link.number}`,
            description:
              index === requests.length - 1
                ? "Merge it from its line, or ask its thread."
                : "The PRs after it were not sent either. Merge them from their lines, or ask their threads.",
          },
    );
    /* oxlint-enable t3code/no-untranslated-copy */
    return;
  }
}
