/** The parts of a card's hold drawn in the timeline — see forkAnsweringHold. */
import { type ContextType, type ReactNode, use, useLayoutEffect, useRef } from "react";

import type { MessagesTimelineRow } from "~/components/chat/MessagesTimeline.logic";
import { TimelineRowCtx } from "~/components/chat/timelineRowContext";
import { useStableCallback } from "~/hooks/useStableCallback";

import "./ForkAnswering.css";
import type { ForkAnsweringHold } from "./forkAnsweringHold";

/** An open question or approval, held still while the owner answers it. Outside a timeline, where
    the context is empty, nothing moves it. */
export function ForkAnswering(props: { readonly children: ReactNode }) {
  const hold = (use(TimelineRowCtx) as ContextType<typeof TimelineRowCtx> | null)
    ?.forkAnsweringHold;
  const attach = useStableCallback((card: HTMLDivElement | null) => hold?.attach(card));
  return <div ref={attach}>{props.children}</div>;
}

/** Empty room past the timeline's end while a held card's rows change, so a status line leaving
    below the card, or a short conversation, cannot stop the list scrolling it back into place. */
export function ForkAnsweringRoom(props: {
  readonly rows: ReadonlyArray<MessagesTimelineRow>;
  readonly hold: ForkAnsweringHold;
}) {
  const { rows, hold } = props;
  const shownRowsRef = useRef(rows);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the room in the commit that changes the rows, before the list scrolls for it
  useLayoutEffect(() => {
    if (shownRowsRef.current === rows) return;
    shownRowsRef.current = rows;
    hold.rowsChanged();
  }, [hold, rows]);
  return <div aria-hidden className="in-data-[fork-answering=moved]:h-dvh" />;
}
