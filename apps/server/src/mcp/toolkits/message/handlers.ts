import * as Effect from "effect/Effect";

import * as McpToolAccess from "../../McpToolAccess.ts";
/* fork:begin fork-next-steps — see .fork/customizations.yaml#fork-next-steps */
import { forkOfferNextSteps } from "./forkNextSteps.ts";
/* fork:end fork-next-steps */
/* fork:begin fork-lead-clears-cards — see .fork/customizations.yaml#fork-lead-clears-cards */
import { forkClearWaitingCards } from "./forkClearWaitingCards.ts";
/* fork:end fork-lead-clears-cards */
import { MessageToolkit } from "./tools.ts";

const handlers = {
  send_to_user: McpToolAccess.actsAsCaller((input) =>
    Effect.succeed({
      sentMessage: input.message,
      message: "Shown to the user. Don't repeat it.",
    }),
  ),
  /* fork:begin fork-next-steps — see .fork/customizations.yaml#fork-next-steps */
  offer_next_steps: forkOfferNextSteps,
  /* fork:end fork-next-steps */
  /* fork:begin fork-lead-clears-cards — see .fork/customizations.yaml#fork-lead-clears-cards */
  clear_waiting_cards: forkClearWaitingCards,
  /* fork:end fork-lead-clears-cards */
} satisfies McpToolAccess.Handlers<typeof MessageToolkit.tools>;

export const layer = McpToolAccess.toLayer(MessageToolkit, handlers);
