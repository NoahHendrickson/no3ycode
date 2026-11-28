/**
 * The words a bot panel's row says for a thread's model — see
 * `.fork/customizations.yaml#fork-sprints` (BotThreadsCompactRow).
 */
import { resolveSubagentMetadata } from "@t3tools/client-runtime/state/subagent-display";
import {
  formatSubagentEffort,
  REASONING_EFFORT_OPTION_IDS,
} from "@t3tools/client-runtime/state/thread-execution";
import type { ModelSelection, ServerProvider } from "@t3tools/contracts";
import { getProviderOptionCurrentLabel } from "@t3tools/shared/model";

import { getDisplayModelName } from "~/components/chat/providerIconUtils";

type Provider = Pick<ServerProvider, "driver" | "models">;

export function forkThreadModelWords(
  modelSelection: ModelSelection,
  provider: Provider | undefined,
): { readonly label: string; readonly effort: string | null } {
  const { modelLabel, modelSlug } = resolveSubagentMetadata({
    model: null,
    modelSelection,
    provider,
  });
  const catalogModel = provider?.models.find((model) => model.slug === modelSlug);
  // A short name that opens on its version ("4 Neon", "6 Astra") has dropped the family that
  // names the model; the full name says it. "Opus 5.5" keeps its short form.
  const label =
    catalogModel !== undefined && /^\d/u.test(modelLabel)
      ? getDisplayModelName(catalogModel)
      : modelLabel;
  const effort =
    formatSubagentEffort({ modelSlug, modelSelection, provider }) ??
    (catalogModel === undefined ? null : defaultEffort(catalogModel, modelSelection));
  return { label, effort };
}

/** The effort a thread that saved none runs at: its model's own reasoning default, as the
    composer's effort control reads it. */
function defaultEffort(
  model: Provider["models"][number],
  selection: ModelSelection,
): string | null {
  const selects = (model.capabilities?.optionDescriptors ?? []).filter(
    (descriptor) => descriptor.type === "select",
  );
  const reasoning =
    selects.find((descriptor) => descriptor.role === "reasoning") ??
    REASONING_EFFORT_OPTION_IDS.flatMap((id) => selects.filter((d) => d.id === id))[0];
  return getProviderOptionCurrentLabel(reasoning, selection) ?? null;
}
