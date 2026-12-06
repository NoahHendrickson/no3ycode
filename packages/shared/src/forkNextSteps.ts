/**
 * The next steps an agent offers its owner as buttons — see
 * `.fork/customizations.yaml#fork-next-steps`. An offer is the `offer_next_steps` call itself, read
 * from its input: the server puts a thread's offer on its work report, and the clients draw it.
 */
import { ForkNextSteps, type OrchestrationV2TurnItemStatus } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { resolveT3McpToolId } from "./t3McpToolPresentation.ts";
import { compactDynamicToolOutput } from "./toolOutput.ts";

export const FORK_OFFER_NEXT_STEPS_TOOL_NAME = "offer_next_steps";

const decodeOffer = Schema.decodeUnknownOption(Schema.Struct({ steps: ForkNextSteps }));

/** The steps a finished `offer_next_steps` call offered; null for any other call, or one refused. */
export function forkNextStepsFromToolItem(item: {
  readonly toolName?: string | null | undefined;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly status: OrchestrationV2TurnItemStatus;
}): ForkNextSteps | null {
  if (
    item.status !== "completed" ||
    resolveT3McpToolId(item.toolName) !== FORK_OFFER_NEXT_STEPS_TOOL_NAME ||
    compactDynamicToolOutput(item.output)?.isError === true
  ) {
    return null;
  }
  return Option.getOrNull(decodeOffer(item.input))?.steps ?? null;
}
