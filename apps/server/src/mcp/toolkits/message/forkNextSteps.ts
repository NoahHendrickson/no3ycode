/**
 * `offer_next_steps`: an agent ends its turn with a few steps its owner starts with one click, or
 * closes the ones it offered before — see `.fork/customizations.yaml#fork-next-steps`. The call is
 * the offer: the server reads it from the call's input, so nothing is stored or held open here.
 */
import { ForkNextSteps, isListedThreadLineage, OrchestratorMcpFailure } from "@t3tools/contracts";
import { forkBotWorkOwner, isForkBotThread } from "@t3tools/shared/forkBotTags";
import { FORK_OFFER_NEXT_STEPS_TOOL_NAME, forkOffersOnShell } from "@t3tools/shared/forkNextSteps";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { McpSchema, Tool } from "effect/ai";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { loadCaller } from "../../threadAccess.ts";

/* oxlint-disable t3code/no-untranslated-copy -- read by the agent, never shown as UI copy */
// It affects only the caller's thread, so read-only sandboxes and plan mode may use it.
export const ForkOfferNextStepsTool = Tool.make(FORK_OFFER_NEXT_STEPS_TOOL_NAME, {
  description:
    "Project leads and their threads only. Offer the user 2 to 4 next steps as buttons under your reply, instead of asking in prose what to do next. A click sends that step's label to you as their message, maybe after other messages. The buttons stay open until they click one or dismiss them, or you close them, so close earlier ones that the conversation has answered, replaced or made out of date. Call it last, then end your turn with the reply; don't list the steps there. If you can't finish without the answer, use your question tool instead.",
  parameters: Schema.Struct({
    steps: ForkNextSteps.annotate({
      description: "The one you recommend first. [] to only close earlier ones.",
    }),
    close: Schema.Array(Schema.String).annotate({
      description:
        "Steps you offered earlier that are now answered, replaced or out of date, by label. One label closes every button offered with it. [] when there are none.",
    }),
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
      (!isForkBotThread(caller.tags) && forkBotWorkOwner(caller.tags) === null)
    ) {
      return yield* new OrchestratorMcpFailure({
        code: "invalid_request",
        message:
          "Only a project's lead and the threads it started can offer next steps. Say them in your reply instead.",
      });
    }
    const closes = new Set(input.close);
    const stillOpen = forkOffersOnShell(caller).filter(
      (offer) => !offer.steps.some((step) => closes.has(step.label)),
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
    const shown =
      input.steps.length === 0
        ? "Closed once this turn ends."
        : "Shown under your reply once this turn ends. Don't repeat the steps.";
    return {
      message:
        open.size === 0
          ? shown
          : `${shown} Still open from earlier: ${[...open].map((label) => `"${label}"`).join(", ")}.`,
    };
  }),
);
