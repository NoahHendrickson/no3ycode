/**
 * The words a bot panel's row says for a thread's model — see
 * `.fork/customizations.yaml#fork-sprints` (BotThreadsCompactRow). Panel rows only: a subagent
 * line names its model from the slug and reports only an effort it was given.
 */
import { resolveModelShortName } from "@t3tools/client-runtime/provider-clients";
import { isReasoningSelect } from "@t3tools/client-runtime/model-traits";
import { formatSubagentEffort } from "@t3tools/client-runtime/state/thread-execution";
import type { ModelSelection, ServerProvider } from "@t3tools/contracts";
import {
  formatModelSlugName,
  getProviderOptionCurrentLabel,
  resolveSelectableModel,
} from "@t3tools/shared/model";

import { getDisplayModelName } from "~/components/chat/providerIconUtils";

type Provider = Pick<ServerProvider, "driver" | "models">;
type CatalogModel = Provider["models"][number];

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
  if (catalogModel === undefined) {
    return {
      label: formatModelSlugName(modelSelection.model),
      effort: formatSubagentEffort({
        modelSlug: slug ?? modelSelection.model,
        modelSelection,
        provider,
      }),
    };
  }
  const shortName = resolveModelShortName(catalogModel, provider?.driver);
  return {
    label: getDisplayModelName(
      { ...catalogModel, shortName: shortNameDroppedFamily(shortName) ? undefined : shortName },
      { preferShortName: true },
    ),
    effort:
      formatSubagentEffort({ modelSlug: catalogModel.slug, modelSelection, provider }) ??
      defaultEffort(catalogModel, modelSelection),
  };
}

/** The effort a thread that saved none runs at: its model's own reasoning default. A saved effort
    the catalog no longer lists stays unnamed rather than read as the default. */
function defaultEffort(model: CatalogModel, selection: ModelSelection): string | null {
  const reasoning = model.capabilities?.optionDescriptors?.find(isReasoningSelect);
  if (reasoning === undefined || selection.options?.some((option) => option.id === reasoning.id)) {
    return null;
  }
  return getProviderOptionCurrentLabel(reasoning, selection) ?? null;
}
