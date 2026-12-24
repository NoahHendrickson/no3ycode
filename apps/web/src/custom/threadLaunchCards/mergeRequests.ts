/**
 * Asking launched threads to merge their PRs from the conversation — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The ready-to-merge card, a merge card's
 * lines and its Merge all share it: which PRs a ready card has shown, whether a PR can be merged
 * from here, the sending, and which merges were sent.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  createForkMergeRules,
  forkHostMerges,
  forkMergeSent,
  forkSentMergesAtom,
  type MergeRequest,
  sendForkMerges,
} from "@t3tools/client-runtime/fork-merge-requests";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { PullRequestMergeMethod } from "@t3tools/contracts/pullRequest";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import * as Atom from "effect/reactivity/Atom";

import { usePullRequestDefaultMergeMethodResolver } from "~/components/pullRequest/usePullRequestActions";
import { toastManager } from "~/components/ui/toast";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { pullRequestEnvironment } from "~/state/pullRequests";
import { useUiStateStore } from "~/uiStateStore";

import { useThreadAutoMerge } from "../threadAutoMerge";
import { useTellThread } from "../useTellThread";

const mergeRules = createForkMergeRules(pullRequestEnvironment.detail);
const NOT_OFFERED = Atom.make<boolean | "unknown">(false);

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
  return useAtomValue(
    environmentId === null || projectId === null
      ? NOT_OFFERED
      : mergeRules.offersAtom({ environmentId, projectId, links }),
  );
}

/** Asks threads of one project to merge, in order: the first now, each later one once the PR
    before it has merged. The owner's click is the approval; each thread checks once more first. */
export function useSendMerges(
  environmentId: EnvironmentId,
  projectId: ProjectId | null,
): (requests: ReadonlyArray<MergeRequest>) => Promise<void> {
  const tellThread = useTellThread();
  const resolveProjectDefault = usePullRequestDefaultMergeMethodResolver(environmentId, projectId);
  return (requests) => {
    // The PR list's choice: the project default, else the method last used there.
    const preferred = [resolveProjectDefault(), useUiStateStore.getState().pullRequestMergeMethod];
    return sendMerges(
      requests,
      ({ link }) =>
        projectId === null
          ? (preferred.find((method) => method !== undefined) ?? "squash")
          : mergeRules.method(appAtomRegistry, { environmentId, projectId }, link, preferred),
      tellThread,
    );
  };
}

/** useSendMerges' sending, with a toast for what could not be sent. */
export async function sendMerges(
  requests: ReadonlyArray<MergeRequest>,
  methodOf: (request: MergeRequest) => PullRequestMergeMethod,
  tellThread: (threadRef: ScopedThreadRef, text: string) => Promise<boolean>,
): Promise<void> {
  const failed = await sendForkMerges(appAtomRegistry, requests, methodOf, tellThread);
  if (failed !== null) toastManager.add({ type: "error", ...failed });
}
