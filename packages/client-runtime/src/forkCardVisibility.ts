/**
 * Which questions and next steps a project lead's chat still shows — see
 * `.fork/customizations.yaml#fork-cards-hide-after-a-day`. Every place that chat draws one asks
 * here; the thread that asked never does, so there it stays. Shared by the Mac and iOS.
 */
import type { ForkNextStepsOffer } from "@t3tools/contracts/orchestrationV2";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isForkProjectLead } from "@t3tools/shared/forkBotTags";
import { forkCardHidesAt } from "@t3tools/shared/forkCardExpiry";
import { forkOffersOnShell } from "@t3tools/shared/forkNextSteps";
import * as Equal from "effect/Equal";
import * as Atom from "effect/reactivity/Atom";

import { deadlineStore } from "./clock.ts";
import type { EnvironmentThreadShell } from "./state/models.ts";

type Get = <A>(atom: Atom.Atom<A>) => A;
type ShellAtom = (ref: ScopedThreadRef) => Atom.Atom<EnvironmentThreadShell | null>;

/** Whether a moment (epoch ms) has passed; whoever reads it hears of it then. */
const passedAtom = Atom.family((atMs: number) =>
  Atom.make((get) => {
    const deadline = deadlineStore(atMs);
    get.addFinalizer(deadline.subscribe(() => get.refreshSelf()));
    return deadline.getSnapshot();
  }).pipe(Atom.withLabel("fork-card:passed")),
);

/** The tags a lead's chat reads its cards by; null for any other conversation, which hides none. */
function forkLeadTags(host: EnvironmentThreadShell | null): ReadonlyArray<string> | null {
  return host !== null && isForkProjectLead(host.source) ? (host.source.tags ?? []) : null;
}

/** Whether the chat still shows a question or an offer; `heldAtMs`, as it was then, for a card the
    owner is answering. */
function forkCardShown(
  get: Get,
  leadTags: ReadonlyArray<string> | null,
  card: { readonly id: string; readonly since: string | null },
  heldAtMs: number | null = null,
): boolean {
  const hidesAt = leadTags === null ? null : forkCardHidesAt(card, leadTags);
  if (hidesAt === null) return true;
  return heldAtMs === null ? !get(passedAtom(hidesAt)) : hidesAt > heldAtMs;
}

/** A thread's open offers that the chat still shows, newest first. */
function forkOffersShown(
  get: Get,
  leadTags: ReadonlyArray<string> | null,
  thread: EnvironmentThreadShell,
): ReadonlyArray<ForkNextStepsOffer> {
  return forkOffersOnShell(thread.source).filter((offer) =>
    forkCardShown(get, leadTags, { id: offer.id, since: offer.offeredAt ?? null }),
  );
}

interface CardKey {
  readonly host: ScopedThreadRef;
  readonly id: string;
  readonly since: string;
  readonly heldAtMs: number | null;
}

const SHOWN_ATOM = Atom.make(true);

/** One client's live answers for the chat of `host`; null for a conversation that hosts no threads. */
export type ForkCardVisibility = ReturnType<typeof createForkCardVisibilityAtoms>;

export function createForkCardVisibilityAtoms(threadShellAtom: ShellAtom) {
  // Keyed by value: Effect compares plain objects structurally.
  const cards = Atom.family(({ host, heldAtMs, ...card }: CardKey) =>
    Atom.make((get) => {
      const leadTags = forkLeadTags(get(threadShellAtom(host)));
      return forkCardShown(get, leadTags, card, heldAtMs);
    }).pipe(Atom.withLabel("fork-card:shown")),
  );
  const offers = Atom.family(
    (key: { readonly host: ScopedThreadRef | null; readonly thread: ScopedThreadRef }) =>
      Atom.make((get) => {
        const thread = get(threadShellAtom(key.thread));
        const leadTags = key.host === null ? null : forkLeadTags(get(threadShellAtom(key.host)));
        return thread === null ? [] : forkOffersShown(get, leadTags, thread);
      }).pipe(
        Atom.withEquality<ReadonlyArray<ForkNextStepsOffer>>(Equal.equals),
        Atom.withLabel("fork-card:offers"),
      ),
  );
  return {
    /** Whether the chat shows the question or offer `id`; it does while `since` is not known. */
    cardShownAtom: (
      host: ScopedThreadRef | null,
      card: { readonly id: string; readonly since: string | null },
      heldAtMs: number | null = null,
    ) =>
      host === null || card.since === null
        ? SHOWN_ATOM
        : cards({ host, heldAtMs, id: card.id, since: card.since }),
    /** The offers of `thread` the chat shows, newest first. */
    offersAtom: (host: ScopedThreadRef | null, thread: ScopedThreadRef) => offers({ host, thread }),
  };
}
