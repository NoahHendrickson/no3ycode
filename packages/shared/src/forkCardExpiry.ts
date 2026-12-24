/**
 * When a question or next steps card leaves a project lead's chat — see
 * `.fork/customizations.yaml#fork-cards-hide-after-a-day`. Hiding changes nothing about the card: it
 * stays open where it was asked. The lead's thread carries a tag for each card it brought back, so
 * its server and every client agree on what its chat shows. Approvals never come here.
 */
import { FORK_CARD_SHOWN_TAG_PREFIX } from "./forkBotTags.ts";

export const FORK_CARD_SHOWN_FOR_MS = 24 * 60 * 60 * 1000;

/** In place of a card's key: every hidden card, with those on linked machines, which the lead's own
    server can't list. */
export const FORK_ALL_CARDS = "all";

/** The short name a lead reads and says a card by. FNV-1a: offer and request ids run to 100
    characters, which the lead would read every turn. */
export function forkCardKey(id: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < id.length; index++) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** The card a tag brought back, and when (epoch ms); null for any other tag. */
function readShownTag(tag: string): { readonly key: string; readonly at: number } | null {
  if (!tag.startsWith(FORK_CARD_SHOWN_TAG_PREFIX)) return null;
  const [key = "", stamp = ""] = tag.slice(FORK_CARD_SHOWN_TAG_PREFIX.length).split(":");
  const at = Number.parseInt(stamp, 36);
  return Number.isNaN(at) ? null : { key, at };
}

/** When the card leaves the chat of the lead tagged `leadTags`, in epoch ms: a day after it was
    asked, or a day after the lead last brought it back. Null when its age is unknown (an older
    server's offer), so it stays. */
export function forkCardHidesAt(
  card: { readonly id: string; readonly since: string | null },
  leadTags: ReadonlyArray<string> | undefined,
): number | null {
  const asked = Date.parse(card.since ?? "");
  if (Number.isNaN(asked)) return null;
  const firstHides = asked + FORK_CARD_SHOWN_FOR_MS;
  const key = forkCardKey(card.id);
  let hidesAt = firstHides;
  for (const tag of leadTags ?? []) {
    const shown = readShownTag(tag);
    // Only a card already hidden comes back: `all` gives a newer one no longer than its day.
    if (shown === null || (shown.key !== key && shown.key !== FORK_ALL_CARDS)) continue;
    if (shown.at >= firstHides) hidesAt = Math.max(hidesAt, shown.at + FORK_CARD_SHOWN_FOR_MS);
  }
  return hidesAt;
}

/** The tag that brings `key` back at `nowMs`, and the ones the lead's thread then no longer needs. */
export function forkCardShownAgain(
  leadTags: ReadonlyArray<string> | undefined,
  key: string,
  nowMs: number,
): { readonly add: string; readonly remove: ReadonlyArray<string> } {
  const add = `${FORK_CARD_SHOWN_TAG_PREFIX}${key}:${nowMs.toString(36)}`;
  const remove = (leadTags ?? []).filter((tag) => {
    if (tag === add || !tag.startsWith(FORK_CARD_SHOWN_TAG_PREFIX)) return false;
    const shown = readShownTag(tag);
    return shown === null || shown.key === key || shown.at + FORK_CARD_SHOWN_FOR_MS <= nowMs;
  });
  return { add, remove };
}
