/** What a thread's agent is told of its open next steps — see `.fork/customizations.yaml#fork-next-steps`. */
import type { ForkNextStepsOffer } from "@t3tools/contracts/orchestrationV2";
import type { MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { isSlashCommandMessage } from "./ContextHandoffDelivery.ts";
import { picksForkStep } from "./forkOpenNextSteps.ts";
import { type ForkWaitingCard, readForkWaitingCards } from "./forkWaitingCards.ts";
import type { ProjectionStoreV2 } from "./ProjectionStore.ts";

const labelsOf = (offers: ReadonlyArray<Pick<ForkNextStepsOffer, "steps">>) =>
  offers
    .map((offer) => offer.steps.map((step) => JSON.stringify(step.label)).join(", "))
    .join("; ");

/** How many of its threads' cards a lead's note gives in full: those its chat shows, then the hidden
    ones, oldest first. The rest, and never its own, go without what they ask, but keep their key. */
const FULL_THREAD_CARDS = 12;

const quoted = (text: string, chars: number) =>
  JSON.stringify(text.length > chars ? `${text.slice(0, chars).trimEnd()}…` : text);

function age(since: string, now: DateTime.Utc): string {
  const hours = Math.floor((DateTime.toEpochMillis(now) - Date.parse(since)) / 3_600_000);
  return hours >= 48 ? `${Math.floor(hours / 24)}d old` : hours >= 1 ? `${hours}h old` : "new";
}

const factsOf = ({ facts, showOnly }: ForkWaitingCard) => [
  ...facts.pullRequests.map((link) => `PR #${link.number} ${link.snapshot?.state}`),
  ...(facts.workedSince ? ["its thread has worked since"] : []),
  ...(facts.settled ? ["its thread is settled"] : []),
  ...(showOnly === true ? ["only an answer closes it"] : []),
];

/** One line a lead judges a card by: which thread, how old, what happened since, and what it asks. */
function cardLine(
  card: ForkWaitingCard,
  leadId: ThreadId,
  now: DateTime.Utc,
  full: boolean,
): string {
  const from =
    card.thread.id !== leadId
      ? quoted(card.thread.title, 60)
      : card.about === undefined
        ? "yours"
        : `yours about ${quoted(card.about, 60)}`;
  const kind = card.kind === "steps" ? "next steps" : "question";
  const facts = `- ${card.key}: ${[from, kind, age(card.since, now), ...factsOf(card)].join(", ")}`;
  if (!full) return facts;
  const picks = card.picks.slice(0, 4).map((pick) => quoted(pick, 60));
  return `${facts}: ${[...(card.asks === "" ? [] : [quoted(card.asks, 160)]), picks.join(" / ")].join(" ")}`;
}

/** What a project's lead reads with each message while cards wait on its owner. */
function forkWaitingCardsNote(
  cards: ReadonlyArray<ForkWaitingCard>,
  leadId: ThreadId,
  now: DateTime.Utc,
): string | null {
  if (cards.length === 0) return null;
  let given = 0;
  const group = (header: string, hidden: boolean) => {
    const listed = cards.filter((card) => card.hidden === hidden);
    if (listed.length === 0) return [];
    const own = listed.filter((card) => card.thread.id === leadId);
    const theirs = listed.filter((card) => card.thread.id !== leadId);
    return [
      header,
      ...own.map((card) => cardLine(card, leadId, now, true)),
      ...theirs.map((card) => cardLine(card, leadId, now, given++ < FULL_THREAD_CARDS)),
    ];
  };
  return [
    ...group("Cards in this project still waiting on your owner:", false),
    ...group("Hidden from this chat after a day without an answer, but still open:", true),
    "With clear_waiting_cards, clear those whose subject has since been finished, merged, replaced or decided. When you suspect one, check it once. Leave the rest open and don't mention them. Bring a hidden one back only when your owner asks about it or what is waiting.",
  ].join("\n");
}

/** What the agent reads after a message sent while its offers were open: which one it picks from,
    since the chat may have moved on, and what is still open, so it closes what the message settles. */
function forkNextStepsNote(
  openBefore: ReadonlyArray<ForkNextStepsOffer>,
  text: string,
  /** A lead's own open offers are among its cards; null for any other thread. */
  cards: { readonly note: string | null } | null,
): string | null {
  const from = openBefore.find((offer) => picksForkStep(offer, text) !== undefined);
  const stillOpen = openBefore.filter((offer) => offer !== from);
  const detail = from === undefined ? undefined : picksForkStep(from, text)?.detail;
  const notes = [
    from === undefined
      ? null
      : `This message picks one of the next steps you offered earlier: ${labelsOf([from])}.${detail === undefined ? "" : ` You described it as ${JSON.stringify(detail)}.`} Those buttons are closed now.`,
    cards !== null
      ? cards.note
      : stillOpen.length === 0
        ? null
        : `Next steps you offered earlier are still open to the user as buttons: ${labelsOf(stillOpen)}. If any are now answered or out of date, close them with offer_next_steps (\`close\`). Leave the rest open and don't repeat them.`,
  ].filter((note) => note !== null);
  return notes.length === 0 ? null : `[T3 Code: ${notes.join(" ")}]`;
}

/** `text`, as the provider gets it, with forkNextStepsNote after it. A slash command takes nothing
    added, an empty message asks the agent to continue and must stay empty, and no failed read,
    defects included, may hold a message back. */
export const withForkNextStepsNote = Effect.fn("withForkNextStepsNote")(function* (
  projections: Pick<ProjectionStoreV2["Service"], "getForkOpenOffers"> &
    Parameters<typeof readForkWaitingCards>[0],
  threadId: ThreadId,
  message: { readonly id: MessageId; readonly role: string; readonly text: string },
  text: string,
) {
  if (message.text.trim() === "" || isSlashCommandMessage(message)) return text;
  const readFailed = (cause: unknown) =>
    Effect.logWarning("fork-next-steps.read-failed", { threadId, cause }).pipe(Effect.as(null));
  const openBefore = yield* projections
    .getForkOpenOffers(threadId, message.id)
    .pipe(Effect.catch(readFailed), Effect.catchDefect(readFailed));
  const waiting = yield* readForkWaitingCards(projections, threadId).pipe(
    Effect.catch(readFailed),
    Effect.catchDefect(readFailed),
  );
  const note = forkNextStepsNote(
    openBefore ?? [],
    message.text,
    waiting && { note: forkWaitingCardsNote(waiting, threadId, yield* DateTime.now) },
  );
  return note === null ? text : `${text}\n\n${note}`;
});
