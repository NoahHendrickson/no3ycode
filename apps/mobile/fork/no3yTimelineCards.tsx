/**
 * A project chat's merge and "needs you" cards and strips on the phone, read live — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. client-runtime forkTimelineCards places
 * them, as it does on the Mac; this reads the phone's thread rows for it.
 */
import { useAtomValue } from "@effect/atom-react";
import { useIsFocused } from "@react-navigation/native";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { createForkCardVisibilityAtoms } from "@t3tools/client-runtime/fork-card-visibility";
import {
  createForkTimelineCardAtoms,
  type ForkHeldCards,
  forkPlacesKey,
  forkThreadRowItems,
} from "@t3tools/client-runtime/fork-timeline-cards";
import type { ThreadFeedEntry } from "@t3tools/client-runtime/work-log/thread-feed";
import type {
  EnvironmentId,
  ForkNextStepsOffer,
  RunId,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { createContext, type ReactNode, use } from "react";
import type { SharedValue } from "react-native-reanimated";

import type { ThreadFeedRow } from "../src/features/threads/pending-thread-feed";
import { appAtomRegistry } from "../src/state/atom-registry";
import { ThreadPrDemandProvider } from "../src/state/thread-pr-demand";
import { environmentThreadShells } from "../src/state/threads";
import type { No3yAnswering, No3yAnsweringHold } from "./no3yAnsweringHold";
import { useNo3yBottomNavEnabled } from "./no3yBottomNavEnabled";
import type { No3yHostKind } from "./no3yHostSheet";
import { No3yListReadyContext } from "./no3yListReadyContext";
import type { No3yThreadRow } from "./no3yThreadRows";

/** PRs whose ready-to-merge card has shown, so a remounted row (or a card) keeps it. */
export const readyCardsShown = new Set<string>();

const { cardsAtom, rowThreadsAtom } = createForkTimelineCardAtoms(
  environmentThreadShells.quietThreadShellAtom,
  readyCardsShown,
);

const { questionShownAtom, offersAtom } = createForkCardVisibilityAtoms(
  environmentThreadShells.quietThreadShellAtom,
);

/** The thread a row stands for; null for a report whose thread is unknown. */
function no3yThreadRowRef(row: No3yThreadRow): ScopedThreadRef | null {
  return "thread" in row ? scopeThreadRef(row.thread.environmentId, row.thread.threadId) : null;
}

interface FeedPlaces {
  readonly unsettledRunId: RunId | null;
  readonly key: string;
}

const placesByFeed = new WeakMap<ReadonlyArray<ThreadFeedRow>, FeedPlaces>();

/** Every launched thread's row, every question and approval, and every settled turn's last reply in
    the feed, as forkPlacesKey's one string. `source` is the feed before its folds, which says
    which reply is a turn's last. */
export function no3yPlacesKey(
  feed: ReadonlyArray<ThreadFeedRow>,
  source: ReadonlyArray<ThreadFeedEntry>,
  unsettledRunId: RunId | null,
): string {
  const cached = placesByFeed.get(feed);
  if (cached?.unsettledRunId === unsettledRunId) return cached.key;
  const lastReplies = new Map<RunId, string>();
  for (const entry of source) {
    if (entry.type !== "message" || entry.message.role !== "assistant") continue;
    if (entry.message.runId) lastReplies.set(entry.message.runId, entry.message.id);
  }
  const key = forkPlacesKey(
    feed.map((entry) => {
      const rows =
        entry.type === "no3y-thread-rows"
          ? entry.rows
          : "no3yThreadRows" in entry
            ? (entry.no3yThreadRows ?? [])
            : [];
      return {
        id: entry.id,
        rows: rows.flatMap((row) => {
          const ref = no3yThreadRowRef(row);
          if (ref === null || row.kind !== "launch" || row.mergeOnly === true) return [];
          return [{ id: row.id, ref }];
        }),
        asks:
          entry.type === "no3y-thread-request"
            ? [
                {
                  threadId: entry.request.thread.threadId,
                  key: entry.request.reportKey,
                  kind: entry.request.kind,
                },
              ]
            : [],
        // The rows that draw No3yReplyNextSteps.
        offersOf:
          entry.type === "message" &&
          entry.message.runId &&
          entry.message.runId !== unsettledRunId &&
          !entry.message.streaming &&
          lastReplies.get(entry.message.runId) === entry.message.id
            ? entry.message.runId
            : null,
      };
    }),
  );
  placesByFeed.set(feed, { unsettledRunId, key });
  return key;
}

/** The host whose feed this is, for the cards answered in it. */
export interface No3yFeedHost {
  readonly kind: No3yHostKind;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly hold: No3yAnsweringHold;
  /** How much of the feed the composer covers. */
  readonly composerInset: SharedValue<number>;
}

/** A hook, not an object built in the feed: one that held the list's ref, handed to a plain call
    there, made React Compiler rebuild the list's props each render, and the list then lost the
    keyboard's inset. */
export function useNo3yFeedHost(
  kind: No3yHostKind | null,
  environmentId: EnvironmentId,
  threadId: ThreadId,
  hold: No3yAnsweringHold,
  composerInset: SharedValue<number>,
): No3yFeedHost | null {
  return kind === null ? null : { kind, environmentId, threadId, hold, composerInset };
}

const PlacesKeyContext = createContext("");
const HeldCardsContext = createContext<ForkHeldCards | null>(null);
const FeedHostContext = createContext<No3yFeedHost | null>(null);

export function useNo3yProjectChildRows() {
  const host = use(FeedHostContext);
  return useNo3yBottomNavEnabled() && host?.kind === "sprint";
}

/** Pauses PR polling for every row in a host's feed once, without making each row subscribe to focus. */
function FocusedThreadPrDemand(props: { readonly active: boolean; readonly children: ReactNode }) {
  const focused = useIsFocused();
  return (
    <ThreadPrDemandProvider visible={!props.active || focused}>
      {props.children}
    </ThreadPrDemandProvider>
  );
}

/** Gives the feed's cards its thread rows' places (no3yPlacesKey), its host, what they keep while
    the owner answers one, and the list's ready flag in one constant tree shape. */
export function No3yThreadPlaces(props: {
  readonly placesKey: string;
  readonly host: No3yFeedHost | null;
  readonly held: ForkHeldCards | null;
  readonly listReady: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <FeedHostContext value={props.host}>
      <HeldCardsContext value={props.held}>
        <PlacesKeyContext value={props.placesKey}>
          <No3yListReadyContext value={props.listReady}>
            <FocusedThreadPrDemand active={props.host !== null}>
              {props.children}
            </FocusedThreadPrDemand>
          </No3yListReadyContext>
        </PlacesKeyContext>
      </HeldCardsContext>
    </FeedHostContext>
  );
}

const hostRefOf = (host: No3yFeedHost | null): ScopedThreadRef | null =>
  host === null ? null : scopeThreadRef(host.environmentId, host.threadId);

/** The feed's cards, live but for what a hold keeps. */
export function useNo3yTimelineCards() {
  const host = hostRefOf(use(FeedHostContext));
  return useAtomValue(cardsAtom({ placesKey: use(PlacesKeyContext), host }, use(HeldCardsContext)));
}

/** Whether the feed still shows an open question asked at `since`: a project lead's hides it after
    a day, though not while the owner answers one. */
export function useNo3yQuestionShown(id: string, since: string | null): boolean {
  const heldAtMs = use(HeldCardsContext)?.atMs ?? null;
  return useAtomValue(questionShownAtom(hostRefOf(use(FeedHostContext)), { id, since }, heldAtMs));
}

/** The next steps `threadRef` offers that the feed still shows, newest first. */
export function useNo3yOffersShown(threadRef: ScopedThreadRef): ReadonlyArray<ForkNextStepsOffer> {
  return useAtomValue(offersAtom(hostRefOf(use(FeedHostContext)), threadRef));
}

/** What a card in the feed row `rowId` needs to be answered: the host, and its hold. */
export function useNo3yAnswering(rowId: string): {
  readonly host: No3yFeedHost | null;
  readonly answering: No3yAnswering | null;
} {
  const host = use(FeedHostContext);
  const placesKey = use(PlacesKeyContext);
  return {
    host,
    answering:
      host === null
        ? null
        : host.hold.card(rowId, () => ({
            needsYou: appAtomRegistry.get(cardsAtom({ placesKey, host: hostRefOf(host) }, null))
              .needsYou,
            atMs: Date.now(),
          })),
  };
}

/** What a reply's thread rows (or a turn's, standing) draw, in the feed entry `listId`. */
export function useNo3yThreadRowItems(listId: string, rows: ReadonlyArray<No3yThreadRow>) {
  const refs = rows.flatMap((row) => no3yThreadRowRef(row) ?? []);
  const threads = useAtomValue(rowThreadsAtom(refs, hostRefOf(use(FeedHostContext))));
  const items = forkThreadRowItems(listId, rows, useNo3yTimelineCards(), threads, no3yThreadRowRef);
  return { items, threads };
}
