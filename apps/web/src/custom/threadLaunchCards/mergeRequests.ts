/**
 * Asking launched threads to merge their PRs from the conversation — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The ready-to-merge card, a merge card's
 * lines and its Merge all share it: which PRs a ready card has shown, whether a PR can be merged
 * from here, the sending, and which merges were sent.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  forkHostMerges,
  forkMergeSent,
  forkSentMergesAtom,
  type MergeRequest,
  sendForkMerges,
} from "@t3tools/client-runtime/fork-merge-requests";
import type {
  EnvironmentId,
  ProjectId,
  PullRequestMergeMethod,
  ScopedThreadRef,
  ThreadPullRequestLink,
} from "@t3tools/contracts";

import { usePullRequestDefaultMergeMethodResolver } from "~/components/pullRequest/usePullRequestActions";
import { toastManager } from "~/components/ui/toast";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useUiStateStore } from "~/uiStateStore";

import { useAutoMergeOnAny, useThreadAutoMerge } from "../threadAutoMerge";
import { useTellThread } from "../useTellThread";

/** PRs whose ready-to-merge card has shown, so a remounted row (or a card) keeps it. */
export const readyCardsShown = new Set<string>();

export function recordReadyCardShown(url: string): void {
  readyCardsShown.add(url);
}

/** Whether a merge of any of `requests` was sent and its thread has not picked it up yet. */
export function useMergeSent(requests: ReadonlyArray<MergeRequest>): boolean {
  return useAtomValue(forkSentMergesAtom, (sent) => forkMergeSent(sent, requests));
}

/** Whether the owner can ask for `link`'s merge from here: not stacked (its PR page merges it),
    the host merges, and the host is not set to merge it on its own (the composer's pill holds). */
export function useOffersMerge(
  environmentId: EnvironmentId,
  projectId: ProjectId | null,
  link: ThreadPullRequestLink | null,
): boolean {
  const autoMerge = useThreadAutoMerge(environmentId, projectId, link);
  return link !== null && autoMerge === null && link.stack === null && forkHostMerges(link);
}

/** useOffersMerge across one project's open, unstacked PRs, for Merge all: true or false once
    known, "unknown" while auto-merge has yet to answer. */
export function useOffersMergeAll(
  environmentId: EnvironmentId | null,
  projectId: ProjectId | null,
  links: ReadonlyArray<Pick<ThreadPullRequestLink, "host" | "repository" | "number" | "url">>,
): boolean | "unknown" {
  const autoMerge = useAutoMergeOnAny(environmentId, projectId, links);
  if (links.length === 0 || !links.every(forkHostMerges) || autoMerge === "on") return false;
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

/** useSendMerges' sending, with a toast for what could not be sent. */
export async function sendMerges(
  requests: ReadonlyArray<MergeRequest>,
  method: PullRequestMergeMethod,
  tellThread: (threadRef: ScopedThreadRef, text: string) => Promise<boolean>,
): Promise<void> {
  const failed = await sendForkMerges(appAtomRegistry, requests, method, tellThread);
  if (failed !== null) toastManager.add({ type: "error", ...failed });
}
