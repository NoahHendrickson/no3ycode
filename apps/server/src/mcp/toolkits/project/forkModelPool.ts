import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import type { ServerProvider } from "@t3tools/contracts/server";
import { choosePoolModel, poolUsage, poolWindowLabel } from "@t3tools/shared/usageLimits";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import { ProviderRegistry } from "../../../provider/ProviderRegistry.ts";

export const pickChildModel = Effect.fn("mcp.pickChildModel")(function* <R>(
  pool: readonly ModelSelection[],
  check: (selection: ModelSelection) => Effect.Effect<ModelSelection, OrchestratorMcpFailure, R>,
  allowed: (provider: ServerProvider) => boolean,
) {
  const registry = yield* ProviderRegistry;
  const before = yield* registry.getProviders;
  const started = DateTime.toEpochMillis(yield* DateTime.now);
  const stale = pool.some(({ instanceId, model }) => {
    const provider = before.find((p) => p.instanceId === instanceId);
    return (
      provider && allowed(provider) && poolUsage(provider, model, started).status === "refresh"
    );
  });
  if (stale) {
    // The registry shares automatic reads across simultaneous launches and usage views.
    yield* registry.refreshUsageLimits().pipe(Effect.timeoutOption("12 seconds"));
  }
  const providers = (yield* registry.getProviders).filter(allowed);
  const now = DateTime.toEpochMillis(yield* DateTime.now);
  const candidates: ModelSelection[] = [];
  const rejected = new Set<ModelSelection>();
  const { entries } = choosePoolModel(pool, providers, now);
  const describe = (resets: boolean) =>
    entries
      .map(({ selection, usage }) => {
        const label = `${selection.model} (${selection.instanceId})`;
        if (rejected.has(selection) || usage.status === "unavailable")
          return `${label} unavailable`;
        if (usage.status !== "known") return `${label} usage unknown`;
        return `${label} ${poolWindowLabel(usage.binding)} left${resets && usage.binding.resetsAt ? `, resets ${usage.binding.resetsAt}` : ""}`;
      })
      .join(", ");
  // An unavailable model must not raise the threshold for the other choices.
  for (const { selection, usage } of entries) {
    if (usage.status !== "known" || !usage.meetsReserve) continue;
    const validated = yield* check(selection).pipe(Effect.result);
    if (validated._tag === "Success") candidates.push(validated.success);
    else rejected.add(selection);
  }
  const { next } = choosePoolModel(candidates, providers, now);
  if (next) {
    const { model, instanceId } = next.selection;
    return {
      selection: next.selection,
      reason:
        `Started on ${model} (${instanceId}), the first choice with at least 20% left and within 20 points of the best. ${describe(false)}.`.slice(
          0,
          512,
        ),
    };
  }
  return yield* new OrchestratorMcpFailure({
    code: "invalid_request",
    message: `No child started. No available model has a confirmed 20% left. ${describe(true)}. Ask the owner to choose once with modelSelection or wait. Do not substitute a model.`,
  });
});
