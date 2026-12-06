/**
 * Asking launched threads to merge their PRs from a project's chat on the phone — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The rules and the sending are client-runtime
 * forkMergeRequests, shared with the Mac; this reads them through the phone's own state.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  forkAutoMergeDetail,
  forkHostMerges,
  forkMergeSent,
  forkSentMergesAtom,
  type MergeRequest,
  sendForkMerges,
} from "@t3tools/client-runtime/fork-merge-requests";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ProjectId,
  type ThreadPullRequestKey,
} from "@t3tools/contracts";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { AsyncResult, Atom } from "effect/reactivity";

import * as Dialog from "../src/components/ui/Dialog";
import { appAtomRegistry } from "../src/state/atom-registry";
import { useEnvironmentServerConfig } from "../src/state/entities";
import { mobilePreferencesAtom } from "../src/state/preferences";
import { composerPullRequests } from "../src/state/pull-requests";
import { useEnvironmentScope } from "../src/state/session";
import { tellNo3yThread } from "./no3yTellThread";

interface MergeTargets {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly pullRequests: ReadonlyArray<ThreadPullRequestKey>;
}

const AUTO_MERGE_OFF = Atom.make("off" as const);

// "on" when a host is set to merge any of them on its own; "unknown" until each detail answers.
const autoMergeAtom = Atom.family((key: MergeTargets) =>
  Atom.make((get) => {
    let unknown = false;
    for (const pullRequest of key.pullRequests) {
      const armed = forkAutoMergeDetail(
        get(
          composerPullRequests.detail({
            environmentId: key.environmentId,
            input: { projectId: key.projectId, ...pullRequest, allowStale: false },
          }),
        ),
      );
      if (armed === "unknown") unknown = true;
      else if (armed !== null) return "on" as const;
    }
    return unknown ? ("unknown" as const) : ("off" as const);
  }),
);

/** Whether the owner can ask for these PRs' merges from the chat, all in one project: their host
    merges, and is not set to merge any on its own. "unknown" while auto-merge has yet to answer. */
export function useNo3yOffersMerge(
  environmentId: EnvironmentId | null,
  projectId: ProjectId | null,
  links: ReadonlyArray<ThreadPullRequestKey & { readonly url: string }>,
): boolean | "unknown" {
  const mergeable = links.length > 0 && links.every(forkHostMerges);
  const autoMerge = useAtomValue(
    environmentId === null || projectId === null || !mergeable
      ? AUTO_MERGE_OFF
      : autoMergeAtom({
          environmentId,
          projectId,
          pullRequests: links.map(({ host, repository, number }) => ({ host, repository, number })),
        }),
  );
  if (!mergeable || autoMerge === "on") return false;
  return autoMerge === "off" ? true : "unknown";
}

/** One send of `requests`, in order, and whether it already went out. */
export function useNo3ySendMerges(
  environmentId: EnvironmentId,
  projectId: ProjectId | null,
  requests: ReadonlyArray<MergeRequest>,
) {
  const canSend = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const sent = useAtomValue(forkSentMergesAtom, (merges) => forkMergeSent(merges, requests));
  const settings = useEnvironmentServerConfig(environmentId)?.settings;
  const preferences = useAtomValue(mobilePreferencesAtom);
  // The PR screen's choice: the project default, else the method last used on this phone.
  const method =
    (settings
      ? resolveProjectSettings(settings, projectId).settings.pullRequestMergeMethod
      : null) ??
    (AsyncResult.isSuccess(preferences) ? preferences.value.pullRequestMergeMethod : undefined) ??
    "squash";
  return {
    canSend,
    sent,
    send: () => {
      // A second tap can land before the first one draws.
      if (forkMergeSent(appAtomRegistry.get(forkSentMergesAtom), requests)) return;
      void sendForkMerges(appAtomRegistry, requests, method, tellNo3yThread).then((failed) => {
        if (failed !== null) Dialog.alert(failed.title, failed.description);
      });
    },
  };
}
