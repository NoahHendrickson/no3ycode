// oxlint-disable effecttsgo/global-date -- the deadlines under test run on the platform clock, which the test drives.
// Fork test — see `.fork/customizations.yaml#fork-cards-hide-after-a-day`.
import {
  EnvironmentId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import { type OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  FORK_CARD_SHOWN_FOR_MS,
  forkCardKey,
  forkCardShownAgain,
} from "@t3tools/shared/forkCardExpiry";
import * as DateTime from "effect/DateTime";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { describe, expect, it, vi } from "vite-plus/test";

import { scopeThreadRef } from "./environment/scoped.ts";
import { createForkCardVisibilityAtoms } from "./forkCardVisibility.ts";
import { createForkTimelineCardAtoms, forkPlacesKey } from "./forkTimelineCards.ts";
import { createForkWaitingAtom } from "./forkWaiting.ts";
import { type EnvironmentThreadShell, scopeThreadShell } from "./state/models.ts";
import { v2ThreadShell } from "./state/orchestrationV2TestFixtures.ts";

const START = Date.parse("2026-12-20T09:00:00.000Z");
const HOUR = 3_600_000;
const env = EnvironmentId.make("env");
const refOf = (id: string) => scopeThreadRef(env, ThreadId.make(id));
const lead = refOf("lead");

/** What asks at `hour`, on a shell. */
const offer = (id: string, hour: number) => ({
  forkNextSteps: {
    id: TurnItemId.make(id),
    runId: RunId.make(`run-${id}`),
    offeredAt: new Date(START + hour * HOUR).toISOString(),
    steps: [
      { label: `Merge ${id}`, button: "Merge" },
      { label: `Hold ${id}`, button: "Hold" },
    ],
  },
});
const request = (id: string, kind: "user_input" | "command", hour: number) => ({
  pendingRuntimeRequest: {
    id: RuntimeRequestId.make(id),
    kind,
    createdAt: DateTime.makeUnsafe(START + hour * HOUR),
  } as NonNullable<OrchestrationV2ThreadShell["pendingRuntimeRequest"]>,
});

/** A lead's chat over the threads given, at hour 0 on a clock the test moves. */
function chat(threads: Readonly<Record<string, Partial<OrchestrationV2ThreadShell>>>) {
  const shells = Atom.make<ReadonlyMap<string, EnvironmentThreadShell>>(new Map());
  const quietThreadShellAtom = Atom.family((id: string) =>
    Atom.make((get) => get(shells).get(id) ?? null),
  );
  const shellAtom = (ref: ScopedThreadRef) => quietThreadShellAtom(ref.threadId);
  const registry = AtomRegistry.make();
  const set = (id: string, fields: Partial<OrchestrationV2ThreadShell>) => {
    const threadId = ThreadId.make(id);
    registry.update(shells, (known) =>
      new Map(known).set(
        id,
        scopeThreadShell(env, {
          ...v2ThreadShell,
          id: threadId,
          title: id,
          lineage: { rootThreadId: threadId, parentThreadId: null, relationshipToParent: null },
          tags: id === "lead" ? ["bot", "sprint"] : ["bot-work:lead"],
          ...fields,
        }),
      ),
    );
  };
  registry.mount(shells);
  for (const [id, fields] of Object.entries({ lead: {}, ...threads })) set(id, fields);
  const cards = createForkCardVisibilityAtoms(shellAtom);
  const waiting = createForkWaitingAtom(
    {
      quietThreadShellAtom: shellAtom,
      quietThreadShellsAtom: Atom.make((get) => [...get(shells).values()]),
    },
    cards,
  );
  /** What an open chat reads, kept live as its components would. */
  const live = <A>(atom: Atom.Atom<A>) => {
    registry.mount(atom);
    return () => registry.get(atom);
  };
  const items = live(waiting(lead));
  return {
    set,
    live,
    shellAtom,
    waiting: () => items().items.map(({ id }) => id),
    waitingIn: (id: string) => live(waiting(refOf(id)))().items.map((item) => item.id),
    cards,
    timeline: createForkTimelineCardAtoms(shellAtom, new Set(), cards),
  };
}

/** Runs `test` on a clock that starts at hour 0. */
const onClock = (test: () => void) => () => {
  vi.useFakeTimers({ now: START });
  try {
    test();
  } finally {
    vi.useRealTimers();
  }
};

describe("a project lead's chat", () => {
  it(
    "drops a question and next steps the moment their day ends, and never an approval",
    onClock(() => {
      const project = chat({
        lead: offer("own", 0),
        offers: offer("theirs", 1),
        asks: request("question", "user_input", 2),
        approves: request("approval", "command", 0),
      });
      const drawn = project.live(project.cards.offersAtom(lead, refOf("offers")));
      expect(project.waiting()).toEqual(["own", "approval", "theirs", "question"]);

      // The chat stays open: nothing but the clock moves.
      vi.advanceTimersByTime(FORK_CARD_SHOWN_FOR_MS - 1);
      expect(project.waiting()).toHaveLength(4);
      vi.advanceTimersByTime(1);
      expect(project.waiting()).toEqual(["approval", "theirs", "question"]);
      expect(drawn()).toHaveLength(1);
      vi.advanceTimersByTime(HOUR);
      expect(project.waiting()).toEqual(["approval", "question"]);
      expect(drawn()).toEqual([]);
      vi.advanceTimersByTime(HOUR);
      expect(project.waiting()).toEqual(["approval"]);
      vi.advanceTimersByTime(30 * 24 * HOUR);
      expect(project.waiting()).toEqual(["approval"]);

      // The thread that offered them still does, in its own chat.
      expect(project.waitingIn("offers")).toEqual(["theirs"]);
      expect(project.live(project.cards.offersAtom(null, refOf("offers")))()).toHaveLength(1);
    }),
  );

  it(
    "shows a card its lead brings back for another day, by key or with all the hidden ones",
    onClock(() => {
      const project = chat({
        first: offer("first", 0),
        second: request("second", "user_input", 0),
        newer: offer("newer", 20),
      });
      vi.advanceTimersByTime(30 * HOUR);
      expect(project.waiting()).toEqual(["newer"]);
      const bringBack = (tags: ReadonlyArray<string>, key: string, hour: number) => {
        const { add, remove } = forkCardShownAgain(tags, key, START + hour * HOUR);
        const next = [...tags.filter((tag) => !remove.includes(tag)), add];
        project.set("lead", { tags: next });
        return next;
      };
      const tags = bringBack(["bot", "sprint"], forkCardKey("first"), 30);
      expect(project.waiting()).toEqual(["first", "newer"]);

      vi.advanceTimersByTime(HOUR);
      const all = bringBack(tags, "all", 31);
      expect(project.waiting()).toEqual(["first", "second", "newer"]);
      // `newer` was not hidden, so it still leaves when its own day ends.
      vi.advanceTimersByTime(13 * HOUR);
      expect(project.waiting()).toEqual(["first", "second"]);
      vi.advanceTimersByTime(11 * HOUR);
      expect(project.waiting()).toEqual([]);
      // Tags that no longer show anything go with the next one set.
      expect(bringBack(all, "all", 55).filter((tag) => tag.startsWith("card-shown:"))).toHaveLength(
        1,
      );
    }),
  );

  it(
    "takes a hidden question out of the transcript, but not while its owner answers it",
    onClock(() => {
      const project = chat({
        asks: request("question", "user_input", 0),
        approves: request("approval", "command", 1),
        later: { ...request("later", "user_input", 2), ...offer("theirs", 0) },
      });
      const ids = [
        ["asks", "question", "question"],
        ["approves", "approval", "approval"],
        ["later", "later", "question"],
      ] as const;
      const placesKey = forkPlacesKey(
        ids.map(([id, requestId, kind]) => ({
          id: `list-${id}`,
          rows: [{ id: `row-${id}`, ref: refOf(id) }],
          asks: [{ threadId: ThreadId.make(id), key: `${id}:${requestId}`, kind }],
        })),
      );
      const places = { placesKey, host: lead };
      const stack = project.live(project.timeline.cardsAtom(places, null));
      const lines = (read: typeof stack) =>
        read().needsYou?.lines.map(({ threadRef }) => threadRef.threadId) ?? null;
      expect(lines(stack)).toEqual(["asks", "approves", "later"]);

      vi.advanceTimersByTime(23 * HOUR);
      const hold = { needsYou: stack().needsYou, atMs: START + 23 * HOUR };
      const question = { id: "question", since: new Date(START).toISOString() };
      const held = project.live(project.cards.cardShownAtom(lead, question, hold.atMs));
      const free = project.live(project.cards.cardShownAtom(lead, question, null));
      const heldStack = project.live(project.timeline.cardsAtom(places, hold));
      const steps = () =>
        heldStack().needsYou?.lines.flatMap(({ offers }) => offers.map((held) => held.offer.id));
      expect(steps()).toEqual(["theirs"]);
      vi.advanceTimersByTime(HOUR);
      expect([held(), free()]).toEqual([true, false]);
      expect(lines(heldStack)).toEqual(["asks", "approves", "later"]);
      // Only the questions wait for the owner's answer.
      expect(steps()).toEqual([]);
      expect(lines(stack)).toEqual(["approves", "later"]);
    }),
  );
});
