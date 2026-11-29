/**
 * NoeyLessZen's chunk breaks — see `.fork/customizations.yaml#fork-quiet-live-turn`. With the
 * setting on, a running turn's held reply shows once enough steps came before it, so a long turn
 * reads as chunks of steps with what the agent said between them.
 */
import { type TimelineEntry, workLogEntryIsToolLike } from "~/session-logic";

/** Steps a chunk holds before the next reply may close it. */
const NOEY_LESS_ZEN_CHUNK_STEPS = 10;

/** The held replies that show: each comes after at least NOEY_LESS_ZEN_CHUNK_STEPS steps since the
    last break, and the agent went on after it. The newest held reply never shows; the status line
    reads it, as without the setting. */
export function noeyLessZenBreakIds(
  entries: ReadonlyArray<TimelineEntry>,
  from: number,
  runId: string,
  heldReplyIds: ReadonlyArray<string>,
): ReadonlySet<string> {
  const held = new Set(heldReplyIds);
  const newest = heldReplyIds.at(-1);
  const breaks = new Set<string>();
  let steps = 0;
  for (let index = from; index < entries.length; index += 1) {
    const entry = entries[index]!;
    if (entry.kind === "work") {
      if (entry.entry.runId === runId && workLogEntryIsToolLike(entry.entry)) steps += 1;
    } else if (held.has(entry.id) && entry.id !== newest && steps >= NOEY_LESS_ZEN_CHUNK_STEPS) {
      breaks.add(entry.id);
      steps = 0;
    }
  }
  return breaks;
}
