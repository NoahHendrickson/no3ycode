/**
 * `offer_next_steps`: an agent ends its turn with a few steps its owner starts with one click, or
 * closes the ones it offered before — see `.fork/customizations.yaml#fork-next-steps`. The call is
 * the offer: the server reads it from the call's input, so nothing is stored or held open here.
 */
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { ForkNextSteps, isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { forkBotWorkOwner, isForkBotThread } from "@t3tools/shared/forkBotTags";
import {
  closesForkOffer,
  FORK_OFFER_NEXT_STEPS_TOOL_NAME,
  forkOffersOnShell,
} from "@t3tools/shared/forkNextSteps";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { loadCaller } from "../../threadAccess.ts";

/* oxlint-disable t3code/no-untranslated-copy -- read by the agent, never shown as UI copy */
// It affects only the caller's thread, so read-only sandboxes and plan mode may use it.
export const ForkOfferNextStepsTool = Tool.make(FORK_OFFER_NEXT_STEPS_TOOL_NAME, {
  description:
    "Project leads and their threads only. Offer 2-4 next steps as buttons, best first. [] only closes. A click, even later, sends its label: name the subject, under 9 words. Button: 1-2 words. Call it last, then reply without them. Need an answer to finish? Use your question tool.",
  parameters: Schema.Struct({
    steps: ForkNextSteps,
    close: Schema.Array(Schema.String).annotate({
      description: "Labels of steps now answered or outdated; one closes its offer.",
    }),
    // Leads' rules explain it (sprintSeedFiles): every agent pays for what is said here.
    about: Schema.optional(ThreadId),
  }),
  success: Schema.Struct({ message: Schema.String }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
  ],
})
  .annotate(Tool.Title, "Offer next steps")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const forkOfferNextSteps = McpToolAccess.actsAsCaller(
  Effect.fn("mcp.forkOfferNextSteps")(function* (input: {
    readonly steps: ForkNextSteps;
    readonly close: ReadonlyArray<string>;
  }) {
    const { caller } = yield* loadCaller();
    // A subagent inherits its parent's tags, and its parent speaks for it.
    if (
      caller === undefined ||
      !isListedThreadLineage(caller.lineage) ||
      (!isForkBotThread(caller.tags) &&
        !caller.forkWorkOwner &&
        forkBotWorkOwner(caller.tags) === null)
    ) {
      return yield* new OrchestratorMcpFailure({
        code: "invalid_request",
        message:
          "Only a project's lead and the threads it started can offer next steps. Say them in your reply instead.",
      });
    }
    const offers = forkOffersOnShell(caller);
    const stillOpen = offers.filter((offer) => !closesForkOffer(offer, input.close));
    // Said, not refused: the user may have just clicked or dismissed it.
    const unknown = input.close.filter(
      (label) => !offers.some((offer) => closesForkOffer(offer, [label])),
    );
    const open = new Set(stillOpen.flatMap((offer) => offer.steps.map((step) => step.label)));
    // A click sends only the label, so two open steps can't share one.
    const repeated = input.steps.find((step) => open.has(step.label));
    if (repeated !== undefined) {
      return yield* new OrchestratorMcpFailure({
        code: "invalid_request",
        message: `You already offered "${repeated.label}" and it is still open. Put it in \`close\` to replace those steps, or word this one differently.`,
      });
    }
    const quoted = (labels: Iterable<string>) =>
      Array.from(labels, (label) => `"${label}"`).join(", ");
    const message = [
      ...(stillOpen.length < offers.length ? ["Closed once this turn ends."] : []),
      ...(unknown.length > 0 ? [`No open step is called ${quoted(unknown)}.`] : []),
      ...(input.steps.length > 0
        ? ["Shown under your reply once this turn ends. Don't repeat the steps."]
        : []),
      ...(open.size > 0 ? [`Still open from earlier: ${quoted(open)}.`] : []),
    ].join(" ");
    return { message: message || "Nothing to show or close." };
  }),
);
