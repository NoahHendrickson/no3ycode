/** What a thread's agent is told of its open next steps — see `.fork/customizations.yaml#fork-next-steps`. */
import type { ForkNextStepsOffer, MessageId, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { isSlashCommandMessage } from "./ContextHandoffDelivery.ts";
import { picksForkStep } from "./forkOpenNextSteps.ts";
import type { ProjectionStoreV2 } from "./ProjectionStore.ts";

const labelsOf = (offers: ReadonlyArray<Pick<ForkNextStepsOffer, "steps">>) =>
  offers
    .map((offer) => offer.steps.map((step) => JSON.stringify(step.label)).join(", "))
    .join("; ");

/** What the agent reads after a message sent while its offers were open: which one it picks from,
    since the chat may have moved on, and what is still open, so it closes what the message settles. */
function forkNextStepsNote(
  openBefore: ReadonlyArray<ForkNextStepsOffer>,
  text: string,
): string | null {
  const from = openBefore.find((offer) => picksForkStep(offer, text) !== undefined);
  const stillOpen = openBefore.filter((offer) => offer !== from);
  const detail = from === undefined ? undefined : picksForkStep(from, text)?.detail;
  const notes = [
    from === undefined
      ? null
      : `This message picks one of the next steps you offered earlier: ${labelsOf([from])}.${detail === undefined ? "" : ` You described it as ${JSON.stringify(detail)}.`} Those buttons are closed now.`,
    stillOpen.length === 0
      ? null
      : `Next steps you offered earlier are still open to the user as buttons: ${labelsOf(stillOpen)}. If any are now answered or out of date, close them with offer_next_steps (\`close\`). Leave the rest open and don't repeat them.`,
  ].filter((note) => note !== null);
  return notes.length === 0 ? null : `[T3 Code: ${notes.join(" ")}]`;
}

/** `text`, as the provider gets it, with forkNextStepsNote after it. A slash command takes nothing
    added, an empty message asks the agent to continue and must stay empty, and no failed read,
    defects included, may hold a message back. */
export const withForkNextStepsNote = Effect.fn("withForkNextStepsNote")(function* (
  projections: Pick<ProjectionStoreV2["Service"], "getForkOpenOffers">,
  threadId: ThreadId,
  message: { readonly id: MessageId; readonly role: string; readonly text: string },
  text: string,
) {
  if (message.text.trim() === "" || isSlashCommandMessage(message)) return text;
  const readFailed = (cause: unknown) =>
    Effect.logWarning("fork-next-steps.read-failed", { threadId, cause }).pipe(Effect.as([]));
  const openBefore = yield* projections
    .getForkOpenOffers(threadId, message.id)
    .pipe(Effect.catch(readFailed), Effect.catchDefect(readFailed));
  const note = forkNextStepsNote(openBefore, message.text);
  return note === null ? text : `${text}\n\n${note}`;
});
