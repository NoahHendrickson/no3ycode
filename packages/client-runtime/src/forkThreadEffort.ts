/**
 * The effort a thread row names beside its model — see `.fork/customizations.yaml#fork-sprints`
 * (the Mac's panel and conversation rows, custom/forkThreadModel.logic) and
 * `#no3y-sprint-threads-sheet` (iOS). Shared so both read effort the same way.
 */
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerProvider } from "@t3tools/contracts/server";
import { getProviderOptionCurrentLabel, resolveSelectableModel } from "@t3tools/shared/model";

import { isReasoningSelect } from "./modelTraits.ts";
import { formatSubagentEffort } from "./state/threadExecution.ts";

/** The saved effort, else the model's own reasoning default; a saved effort the catalog no longer
    lists stays unnamed rather than read as the default. Null before providers load. */
export function forkThreadEffort(
  modelSelection: ModelSelection,
  provider: Pick<ServerProvider, "driver" | "models"> | undefined,
): string | null {
  if (provider === undefined) return null;
  const slug = resolveSelectableModel(provider.driver, modelSelection.model, provider.models);
  const model = provider.models.find((candidate) => candidate.slug === slug);
  const saved = formatSubagentEffort({
    modelSlug: model?.slug ?? slug ?? modelSelection.model,
    modelSelection,
    provider,
  });
  if (saved !== null || model === undefined) return saved;
  const reasoning = model.capabilities?.optionDescriptors?.find(isReasoningSelect);
  if (
    reasoning === undefined ||
    modelSelection.options?.some((option) => option.id === reasoning.id)
  ) {
    return null;
  }
  return getProviderOptionCurrentLabel(reasoning, modelSelection) ?? null;
}
