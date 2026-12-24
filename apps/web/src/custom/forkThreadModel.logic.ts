/**
 * The words a bot panel's row says for a thread's model — see
 * `.fork/customizations.yaml#fork-sprints` (BotThreadsCard). Panel rows only: a subagent
 * line names its model from the slug and reports only an effort it was given.
 */
import { forkThreadEffort } from "@t3tools/client-runtime/fork-thread-effort";
import { resolveModelShortName } from "@t3tools/client-runtime/provider-clients";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerProvider } from "@t3tools/contracts/server";
import { formatModelSlugName, resolveSelectableModel } from "@t3tools/shared/model";

import { getDisplayModelName } from "~/components/chat/providerIconUtils";

type Provider = Pick<ServerProvider, "driver" | "models">;

/** A short name that opens on its version ("4 Neon", "6 Astra") has dropped the family that names
    the model; "Opus 5.5" has not. */
function shortNameDroppedFamily(shortName: string | undefined): boolean {
  return shortName !== undefined && /^\d/u.test(shortName);
}

export function forkThreadModelWords(
  modelSelection: ModelSelection,
  provider: Provider | undefined,
): { readonly label: string; readonly effort: string | null } {
  const slug =
    provider === undefined
      ? null
      : resolveSelectableModel(provider.driver, modelSelection.model, provider.models);
  const catalogModel = provider?.models.find((model) => model.slug === slug);
  const effort = forkThreadEffort(modelSelection, provider);
  if (catalogModel === undefined) {
    return { label: formatModelSlugName(modelSelection.model), effort };
  }
  const shortName = resolveModelShortName(catalogModel, provider?.driver);
  return {
    label: getDisplayModelName(
      { ...catalogModel, shortName: shortNameDroppedFamily(shortName) ? undefined : shortName },
      { preferShortName: true },
    ),
    effort,
  };
}
