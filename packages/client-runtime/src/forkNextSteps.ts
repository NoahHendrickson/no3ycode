// oxlint-disable effecttsgo/global-timers -- Runs from a click in both clients, outside an Effect runtime.
/**
 * Picking a next step or dismissing an offer, shared by the Mac and iOS — see
 * `.fork/customizations.yaml#fork-next-steps`. A thread's shell carries its open offers.
 */
import { forkOfferDismissal } from "@t3tools/shared/forkNextSteps";
import * as Atom from "effect/reactivity/Atom";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

/** A risky step's button after its first click, e.g. "Confirm merge"; an acronym keeps its case. */
export function forkConfirmLabel(button: string): string {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
  return `Confirm ${/^\p{Lu}(?!\p{Lu})/u.test(button) ? button.charAt(0).toLowerCase() + button.slice(1) : button}`;
}

/** The step picked from an offer, by its place; `sent` once the server has it. */
export interface ForkPickedStep {
  readonly index: number;
  readonly sent: boolean;
}

/** How long a sent step stays picked while the thread's shell catches up and closes the offer. After
    that, an offer still drawn is open again: its owner took the message back. */
const SENT_MS = 5_000;

/** By offer id, outside the cards: both apps remount a conversation's rows, and an offer can show
    in two places. */
export const forkPickedStepsAtom = Atom.make<Readonly<Record<string, ForkPickedStep>>>({}).pipe(
  Atom.keepAlive,
  Atom.withLabel("fork-next-steps:picked"),
);

/** Sends a step once, however many clicks land before the first one draws; false when `tell` could
    not confirm it. */
export async function sendForkNextStep(
  registry: AtomRegistry.AtomRegistry,
  offerId: string,
  index: number,
  tell: () => Promise<boolean>,
): Promise<boolean> {
  if (registry.get(forkPickedStepsAtom)[offerId] !== undefined) return true;
  const pick = (sent: boolean) =>
    registry.update(forkPickedStepsAtom, (picked) => ({ ...picked, [offerId]: { index, sent } }));
  const forget = () =>
    registry.update(forkPickedStepsAtom, (picked) =>
      Object.fromEntries(Object.entries(picked).filter(([id]) => id !== offerId)),
    );
  pick(false);
  if (!(await tell())) {
    forget();
    return false;
  }
  pick(true);
  setTimeout(forget, SENT_MS);
  return true;
}

/** Puts an offer away for good, on every device, and returns what takes that back; null when the
    server refused. */
export async function dismissForkOffer(
  offerId: string,
  thread: {
    readonly setTag: (tag: string, tagged: boolean) => Promise<boolean>;
    readonly readTags: () => ReadonlyArray<string> | undefined;
  },
): Promise<(() => void) | null> {
  const { add, remove } = forkOfferDismissal(thread.readTags(), offerId);
  if (!(await thread.setTag(add, true))) return null;
  for (const stale of remove) void thread.setTag(stale, false);
  return () => void thread.setTag(add, false);
}

/** A failed send can still have arrived (its reply was lost), so the words never say it did not. */
/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
export const FORK_STEP_UNCONFIRMED = {
  title: "That step may not have sent",
  description: "Check the thread before you send it again.",
};

/** A step's button once it is picked. */
export function forkPickedLabel(picked: ForkPickedStep): string {
  return picked.sent ? "Sent" : "Sending…";
}
/* oxlint-enable t3code/no-untranslated-copy */
