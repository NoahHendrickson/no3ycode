/**
 * What waits on the owner in a conversation, for the chip that keeps it in reach once the chat moves
 * on — see `.fork/customizations.yaml#fork-next-steps`. Shared by the Mac and iOS.
 */
import {
  type ForkNextStepsOffer,
  isListedThreadLineage,
  type OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import type { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { forkOffersOnShell } from "@t3tools/shared/forkNextSteps";
import * as DateTime from "effect/DateTime";
import * as Atom from "effect/reactivity/Atom";
import * as Equal from "effect/Equal";

import { scopeThreadRef } from "./environment/scoped.ts";
import { isHostChild } from "./forkBotWorkRoster.ts";
import type { ForkCardVisibility } from "./forkCardVisibility.ts";
import { isSprintThread } from "./forkSprintThreads.ts";
import { parseThreadKey, threadKey } from "./state/entities.ts";
import type { EnvironmentThreadShell } from "./state/models.ts";

export type ForkWaitingItem = {
  /** The offer's or request's id. */
  readonly id: string;
  /** The thread that offers or asks. */
  readonly threadRef: ScopedThreadRef;
  /** The conversation's own offer, rather than one of its threads'. */
  readonly own: boolean;
  /** ISO; null for an offer from an older server. */
  readonly since: string | null;
} & (
  | { readonly kind: "offer"; readonly offer: ForkNextStepsOffer }
  | { readonly kind: "question" | "approval"; readonly requestId: RuntimeRequestId }
);

const threadItems = (thread: EnvironmentThreadShell, own: boolean): ForkWaitingItem[] => {
  const at = { threadRef: scopeThreadRef(thread.environmentId, thread.id), own };
  const request = own ? null : thread.source.pendingRuntimeRequest;
  const items: ForkWaitingItem[] = forkOffersOnShell(thread.source).map((offer) => ({
    ...at,
    kind: "offer",
    id: offer.id,
    since: offer.offeredAt ?? null,
    offer,
  }));
  // auth_refresh asks nothing of the owner.
  if (request !== null && request.kind !== "auth_refresh") {
    items.push({
      ...at,
      kind: request.kind === "user_input" ? "question" : "approval",
      id: request.id,
      since: DateTime.formatIso(request.createdAt),
      requestId: request.id,
    });
  }
  return items;
};

/** The conversation's own offers, and a project's threads' offers, questions and approvals, oldest
    first. Its own question is the composer's card already. */
function forkWaitingItems(
  host: EnvironmentThreadShell,
  threads: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyArray<ForkWaitingItem> {
  const hostRef = { environmentId: host.environmentId, threadId: host.id };
  return [
    ...threadItems(host, true),
    ...threads
      // A subagent or side chat inherits its parent's tags; its parent asks for it.
      .filter((thread) => isListedThreadLineage(thread.lineage) && isHostChild(thread, hostRef))
      .flatMap((thread) => threadItems(thread, false)),
  ].sort((left, right) => (left.since ?? "").localeCompare(right.since ?? ""));
}

/** Whether the chat already ends with everything that waits: its own offer, made by its latest turn.
    A thread's card can be drawn further up, or not at all under a merge card, so it never counts. */
export function forkWaitingAtEnd(
  items: ReadonlyArray<ForkWaitingItem>,
  runs: ReadonlyArray<Pick<OrchestrationV2Run, "id" | "startedAt" | "status">>,
): boolean {
  const latest = runs.findLast((run) => run.startedAt !== null && run.status !== "rolled_back");
  return items.every(
    (item) => item.own && item.kind === "offer" && item.offer.runId === latest?.id,
  );
}

/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/** The chip's words. */
export function forkWaitingLabel(items: ReadonlyArray<ForkWaitingItem>): string {
  if (items.length !== 1) return `${items.length} waiting`;
  switch (items[0]!.kind) {
    case "offer":
      return "Pick next step";
    case "question":
      return "Answer question";
    case "approval":
      return "Review approval";
  }
}
/* oxlint-enable t3code/no-untranslated-copy */

export interface ForkWaiting {
  readonly items: ReadonlyArray<ForkWaitingItem>;
  /** Whether the conversation's card is open. */
  readonly open: boolean;
}

/** What waited when the owner opened a conversation's card (by thread key), which stays open until all
    of that is dealt with. */
const openedAtom = Atom.family((key: string) =>
  Atom.make<ReadonlySet<string>>(new Set<string>()).pipe(
    Atom.withLabel(`fork-waiting:opened:${key}`),
  ),
);

/** A client's live read of what waits; write to open or close the card. Only a project's chat reads
    the thread list. */
export function createForkWaitingAtom(
  shells: {
    readonly quietThreadShellAtom: (
      ref: ScopedThreadRef,
    ) => Atom.Atom<EnvironmentThreadShell | null>;
    readonly quietThreadShellsAtom: Atom.Atom<ReadonlyArray<EnvironmentThreadShell>>;
  },
  { cardShownAtom }: ForkCardVisibility,
) {
  const itemsAtom = Atom.family((key: string) =>
    Atom.make((get): ReadonlyArray<ForkWaitingItem> => {
      const hostRef = parseThreadKey(key);
      const host = get(shells.quietThreadShellAtom(hostRef));
      if (host === null) return [];
      return forkWaitingItems(
        host,
        isSprintThread(host.source) ? get(shells.quietThreadShellsAtom) : [],
      ).filter((item) => item.kind === "approval" || get(cardShownAtom(hostRef, item)));
    }).pipe(
      Atom.withEquality<ReadonlyArray<ForkWaitingItem>>(Equal.equals),
      Atom.withLabel(`fork-waiting:items:${key}`),
    ),
  );
  const family = Atom.family((key: string) =>
    Atom.writable(
      (get): ForkWaiting => {
        const items = get(itemsAtom(key));
        const opened = get(openedAtom(key));
        return { items, open: items.some((item) => opened.has(item.id)) };
      },
      (context, open: boolean) =>
        context.set(
          openedAtom(key),
          new Set(open ? context.get(itemsAtom(key)).map((item) => item.id) : []),
        ),
    ).pipe(Atom.withLabel(`fork-waiting:${key}`)),
  );
  return (ref: ScopedThreadRef) => family(threadKey(ref));
}
