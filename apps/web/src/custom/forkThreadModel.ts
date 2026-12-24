/**
 * A thread's provider and model, as a bot panel's row (BotThreadsCard) and a conversation's
 * thread row (ForkThreadHookRow) read them. Each value is selected on its own, so a providers
 * update re-renders only the rows whose words changed.
 */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerProvider } from "@t3tools/contracts/server";

import { serverEnvironment } from "~/state/server";

import { forkThreadModelWords } from "./forkThreadModel.logic";

interface ThreadModelSource {
  readonly environmentId: EnvironmentId;
  readonly modelSelection: ModelSelection;
  readonly runtime: { readonly providerInstanceId?: string | null | undefined } | null;
}

const instanceOf = (thread: ThreadModelSource) =>
  thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;

const findProvider = (all: ReadonlyArray<ServerProvider> | null | undefined, instanceId: string) =>
  all?.find((candidate) => candidate.instanceId === instanceId);

/** The provider a thread runs on; no driver before providers load. */
export function useForkThreadProvider(thread: ThreadModelSource) {
  const { environmentId } = thread;
  const instanceId = instanceOf(thread);
  const driver = useAtomValue(
    serverEnvironment.providersValueAtom(environmentId),
    (all) => findProvider(all, instanceId)?.driver ?? null,
  );
  return { environmentId, instanceId, driver };
}

export type ForkThreadProvider = ReturnType<typeof useForkThreadProvider>;

/** The provider, plus the model and effort in words. Before providers load the label is the
    slug's, and there is no effort. */
export function useForkThreadModel(thread: ThreadModelSource) {
  const identity = useForkThreadProvider(thread);
  const providers = serverEnvironment.providersValueAtom(identity.environmentId);
  const words = (all: ReadonlyArray<ServerProvider> | null | undefined) =>
    forkThreadModelWords(thread.modelSelection, findProvider(all, identity.instanceId));
  const label = useAtomValue(providers, (all) => words(all).label);
  const effort = useAtomValue(providers, (all) => words(all).effort);
  return { ...identity, label, effort };
}

export type ForkThreadModel = ReturnType<typeof useForkThreadModel>;
