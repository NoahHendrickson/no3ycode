/** The parts of a card's hold drawn in the timeline — see forkAnsweringHold. */
import { type ReactNode, use, useLayoutEffect, useRef } from "react";

import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { useStableCallback } from "~/hooks/useStableCallback";

import "./ForkAnswering.css";
import { markForkAnsweringMoved } from "./forkAnsweringHold";
import { useForkTimelineCards } from "./forkMergeCards";

/** An open question or approval, held still while the owner answers it. */
export function ForkAnswering(props: { readonly children: ReactNode }) {
  const { forkAnsweringHold: hold, forkMergeCardPlacesKey } = use(TimelineRowCtx);
  const cards = useForkTimelineCards(forkMergeCardPlacesKey, true, hold);
  const readCards = useStableCallback(() => cards);
  const attach = useStableCallback((card: HTMLDivElement | null) =>
    card === null ? undefined : hold.attach(card, readCards),
  );
  return <div ref={attach}>{props.children}</div>;
}

/** Empty room past the timeline's end while a held card's rows change, so a status line leaving
    below the card, or a short conversation, cannot stop the list scrolling it back into place. */
export function ForkAnsweringRoom(props: { readonly rows: ReadonlyArray<MessagesTimelineRow> }) {
  const { rows } = props;
  const roomRef = useRef<HTMLDivElement>(null);
  const shownRowsRef = useRef(rows);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the room in the commit that changes the rows, before the list scrolls for it
  useLayoutEffect(() => {
    if (shownRowsRef.current === rows) return;
    shownRowsRef.current = rows;
    if (roomRef.current !== null) markForkAnsweringMoved(roomRef.current);
  }, [rows]);
  return <div ref={roomRef} aria-hidden className="in-data-[fork-answering=moved]:h-dvh" />;
}
