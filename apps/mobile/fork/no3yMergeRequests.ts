/**
 * Asking launched threads to merge their PRs from a project's chat on the phone — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The rules and the sending are client-runtime
 * forkMergeRequests, shared with the Mac; this reads them through the phone's own state.
 */
import { useAtomValue } from "@effect/atom-react";
import { useIsFocused } from "@react-navigation/native";
import {
  createForkMergeRules,
  forkMergeSent,
  type ForkMergeTargets,
  forkSentMergesAtom,
  type MergeRequest,
  sendForkMerges,
} from "@t3tools/client-runtime/fork-merge-requests";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { useState } from "react";

import * as Dialog from "../src/components/ui/Dialog";
import { appAtomRegistry } from "../src/state/atom-registry";
import { useEnvironmentServerConfig } from "../src/state/entities";
import { mobilePreferencesAtom } from "../src/state/preferences";
import { composerPullRequests } from "../src/state/pull-requests";
import { useEnvironmentScope } from "../src/state/session";
import { tellNo3yThread } from "./no3yTellThread";

const mergeRules = createForkMergeRules(composerPullRequests.detail);
const NOT_OFFERED = Atom.make<boolean | "unknown">(false);

/** Whether the owner can ask for these PRs' merges from the chat (forkMergeRules' offersAtom). A
    chat left under another screen stops reading PRs and keeps its last answer. */
export function useNo3yOffersMerge(
  environmentId: EnvironmentId | null,
  projectId: ProjectId | null,
  links: ForkMergeTargets["links"],
): boolean | "unknown" {
  const focused = useIsFocused();
  const asked = environmentId !== null && projectId !== null && links.length > 0;
  const answer = useAtomValue(
    asked && focused ? mergeRules.offersAtom({ environmentId, projectId, links }) : NOT_OFFERED,
  );
  const [last, setLast] = useState(answer);
  if (focused && last !== answer) setLast(answer);
  return focused ? answer : asked && last;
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
  const preferred = [
    settings ? resolveProjectSettings(settings, projectId).settings.pullRequestMergeMethod : null,
    AsyncResult.isSuccess(preferences) ? preferences.value.pullRequestMergeMethod : null,
  ];
  return {
    canSend,
    sent,
    send: () => {
      // A second tap can land before the first one draws.
      if (projectId === null) return;
      if (forkMergeSent(appAtomRegistry.get(forkSentMergesAtom), requests)) return;
      void sendForkMerges(
        appAtomRegistry,
        requests,
        ({ link }) =>
          mergeRules.method(appAtomRegistry, { environmentId, projectId }, link, preferred),
        tellNo3yThread,
      ).then((failed) => {
        if (failed !== null) Dialog.alert(failed.title, failed.description);
      });
    },
  };
}
