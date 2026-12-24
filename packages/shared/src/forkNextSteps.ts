/**
 * The next steps an agent offers its owner as buttons — see
 * `.fork/customizations.yaml#fork-next-steps`. An offer is the `offer_next_steps` call itself, read
 * from its input: the server puts a thread's open offers on its shell, and the clients draw them.
 */
import {
  ForkNextSteps,
  type ForkNextStepsOffer,
  type OrchestrationV2ThreadShell,
  type OrchestrationV2TurnItemStatus,
} from "@t3tools/contracts/orchestrationV2";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { FORK_NEXT_STEPS_DISMISSED_TAG_PREFIX } from "./forkBotTags.ts";
import { resolveT3McpToolId } from "./t3McpToolPresentation.ts";
import { compactDynamicToolOutput } from "./toolOutput.ts";

export const FORK_OFFER_NEXT_STEPS_TOOL_NAME = "offer_next_steps";

/** Only a thread's latest calls can have an offer open: days of a busy lead's, about 1 ms to read.
    It also bounds the thread's dismissed tags. */
export const FORK_NEXT_STEPS_LOOKBACK = 50;

const decodeCall = Schema.decodeUnknownOption(
  Schema.Struct({
    steps: ForkNextSteps,
    close: Schema.Array(Schema.String),
    about: Schema.optional(ThreadId),
  }),
);

/** What a finished `offer_next_steps` call offered and closed; null for any other call, one refused,
    or one from before `close`, whose offer any later message closed. */
export function forkNextStepsCallOf(item: {
  readonly toolName?: string | null | undefined;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly status: OrchestrationV2TurnItemStatus;
}): {
  readonly steps: ForkNextSteps;
  readonly close: ReadonlyArray<string>;
  readonly about?: ThreadId | undefined;
} | null {
  if (
    item.status !== "completed" ||
    resolveT3McpToolId(item.toolName) !== FORK_OFFER_NEXT_STEPS_TOOL_NAME ||
    compactDynamicToolOutput(item.output)?.isError === true
  ) {
    return null;
  }
  return Option.getOrNull(decodeCall(item.input));
}

/** Whether a call's `close` names one of the offer's steps, which closes all of it. */
export function closesForkOffer(
  offer: Pick<ForkNextStepsOffer, "steps">,
  labels: Iterable<string>,
): boolean {
  const closed = new Set(Array.from(labels, (label) => label.trim()));
  return offer.steps.some((step) => closed.has(step.label.trim()));
}

/** A thread's open offers, newest first. */
export function forkOffersOnShell(
  shell: Pick<OrchestrationV2ThreadShell, "forkNextSteps" | "forkEarlierNextSteps">,
): ReadonlyArray<ForkNextStepsOffer> {
  return shell.forkNextSteps === undefined
    ? []
    : [shell.forkNextSteps, ...(shell.forkEarlierNextSteps ?? [])];
}

/** The tag that says the owner dismissed an offer. The end of its id, which a tag has room for. */
export function forkOfferDismissedTag(offerId: string): string {
  return `${FORK_NEXT_STEPS_DISMISSED_TAG_PREFIX}${offerId.slice(-40)}`;
}

export function isForkOfferDismissed(
  tags: ReadonlyArray<string> | undefined,
  offerId: string,
): boolean {
  return tags?.includes(forkOfferDismissedTag(offerId)) === true;
}

/** The tag that dismisses an offer, and the older ones a thread tagged `tags` then no longer needs. */
export function forkOfferDismissal(
  tags: ReadonlyArray<string> | undefined,
  offerId: string,
): { readonly add: string; readonly remove: ReadonlyArray<string> } {
  const add = forkOfferDismissedTag(offerId);
  const dismissed = (tags ?? []).filter(
    (tag) => tag !== add && tag.startsWith(FORK_NEXT_STEPS_DISMISSED_TAG_PREFIX),
  );
  return { add, remove: [...dismissed, add].slice(0, -FORK_NEXT_STEPS_LOOKBACK) };
}
