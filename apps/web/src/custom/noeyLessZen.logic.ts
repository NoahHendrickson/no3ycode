/**
 * Which of a running turn's replies stay held — see `.fork/customizations.yaml#fork-quiet-live-turn`.
 * NoeyLessZen's "chunks" hold lets a reply show once it closes a chunk of steps, so a long turn
 * reads as chunks of steps with what the agent said between them.
 */
import type { RunId } from "@t3tools/contracts/baseSchemas";

import { type TimelineEntry, workLogEntryIsToolLike } from "~/session-logic";

/** How a running turn holds its replies: all of them, or all but the ones that close a chunk. */
export type ForkLiveReplyHold = "all" | "chunks";

/** `held` replies leave the entries; `newest`, when set, stays but draws no row, so the steps
    before it close into one summary row and the steps after it fold into the status line. */
export interface ForkHeldReplies {
  readonly held: ReadonlySet<string>;
  readonly newest: string | undefined;
}

/** Steps a chunk holds before a reply may close it. */
const NOEY_LESS_ZEN_CHUNK_STEPS = 10;

/** The "chunks" hold over `replies` (the held replies, in order, from `from`): a reply shows once
    at least NOEY_LESS_ZEN_CHUNK_STEPS steps came before it since the last shown one and a step
    follows it. The rest stay held; the newest after the last shown reply splits the steps. */
export function noeyLessZenHeldReplies(
  entries: ReadonlyArray<TimelineEntry>,
  from: number,
  runId: RunId,
  replies: ReadonlyArray<string>,
): ForkHeldReplies {
  const isStep = (entry: TimelineEntry) =>
    entry.kind === "work" && entry.entry.runId === runId && workLogEntryIsToolLike(entry.entry);
  const lastStep = entries.findLastIndex(isStep);
  const held = new Set(replies);
  // Held replies since the last shown one; the newest of them splits the steps.
  let since: string[] = [];
  let steps = 0;
  for (let index = from; index < entries.length; index += 1) {
    const entry = entries[index]!;
    if (isStep(entry)) {
      steps += 1;
    } else if (held.has(entry.id)) {
      if (steps >= NOEY_LESS_ZEN_CHUNK_STEPS && index < lastStep) {
        held.delete(entry.id);
        since = [];
        steps = 0;
      } else {
        since.push(entry.id);
      }
    }
  }
  const newest = since.at(-1);
  if (newest !== undefined) held.delete(newest);
  return { held, newest };
}
