/**
 * What a click does to a project's models for new threads, an ordered list of one to three — see
 * `.fork/customizations.yaml#fork-sprints`.
 */
import type { ModelSelection } from "@t3tools/contracts";

import { scheduledTaskModelWithOptions } from "../scheduled/scheduledTaskModel.logic";

export const MAX_THREAD_MODELS = 3;

export type ThreadModelKey = Pick<ModelSelection, "instanceId" | "model">;
type Pool = readonly ModelSelection[];

export function threadModelIndex(pool: Pool, key: ThreadModelKey): number {
  return pool.findIndex((m) => m.instanceId === key.instanceId && m.model === key.model);
}

/** Ticks a model, last in the order, or unticks it; one always stays ticked. */
export function toggleThreadModel(pool: Pool, { instanceId, model }: ThreadModelKey): Pool {
  const index = threadModelIndex(pool, { instanceId, model });
  if (index !== -1) return pool.length === 1 ? pool : pool.filter((_, at) => at !== index);
  return pool.length < MAX_THREAD_MODELS ? [...pool, { instanceId, model }] : pool;
}

/** A click on a row outside its checkbox: the only model gives way to the one clicked; with
    several, the row is its checkbox. */
export function chooseThreadModel(pool: Pool, { instanceId, model }: ThreadModelKey): Pool {
  if (pool.length > 1) return toggleThreadModel(pool, { instanceId, model });
  return threadModelIndex(pool, { instanceId, model }) === -1 ? [{ instanceId, model }] : pool;
}

/** Sets a model's effort and other options, ticking it when it was not. */
export function withThreadModelOptions(
  pool: Pool,
  { instanceId, model }: ThreadModelKey,
  options: ModelSelection["options"],
): Pool {
  const next = scheduledTaskModelWithOptions({ instanceId, model }, options);
  const index = threadModelIndex(pool, next);
  if (index !== -1) return pool.with(index, next);
  return pool.length < MAX_THREAD_MODELS ? [...pool, next] : pool;
}

export function moveThreadModelUp(pool: Pool, index: number): Pool {
  const above = pool[index - 1];
  const moved = pool[index];
  return above && moved ? pool.with(index - 1, moved).with(index, above) : pool;
}
