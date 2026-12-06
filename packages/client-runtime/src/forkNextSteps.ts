/**
 * Whether a thread's offer of next steps, carried by its work report, is still open — see
 * `.fork/customizations.yaml#fork-next-steps`. Shared by the Mac and iOS.
 */
import type { ForkNextStepsOffer } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

/** Open while the thread rests (`idle`, threadRowLiveState) and its owner has sent it nothing
    since: a turn another agent starts ends it with that turn's report, which carries none. */
export function isForkThreadOfferOpen(
  offer: Pick<ForkNextStepsOffer, "offeredAt">,
  thread: {
    readonly archivedAt: string | null;
    readonly settledAt: string | null;
    readonly source: { readonly latestUserAuthoredMessageAt?: DateTime.Utc | null | undefined };
  },
  idle: boolean,
): boolean {
  if (!idle || thread.archivedAt !== null || thread.settledAt !== null) return false;
  const told = thread.source.latestUserAuthoredMessageAt;
  return told == null || DateTime.toEpochMillis(told) < Date.parse(offer.offeredAt);
}

/** A risky step's button after its first click, e.g. "Confirm merge"; an acronym keeps its case. */
export function forkConfirmLabel(button: string): string {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
  return `Confirm ${/^\p{Lu}(?!\p{Lu})/u.test(button) ? button.charAt(0).toLowerCase() + button.slice(1) : button}`;
}
