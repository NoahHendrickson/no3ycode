/**
 * The status line under a sprint or coordinator panel row (`.fork/customizations.yaml#fork-sprints`):
 * what the thread's own working line says, read from the turn items it already streams.
 */
import { commandProgramName } from "@t3tools/client-runtime/work-log/command-label";
import { liveThoughtLine } from "@t3tools/client-runtime/work-log/presentation";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";

import { forkStatusThought } from "../forkWorkingRowLast";

type VisibleTurnItem = OrchestrationV2ThreadProjection["visibleTurnItems"][number];

/** A new prompt or a notification starts a response; a steer joins the one running, and a
    follow-up still queued has not started one (the timeline skips it, session-logic). */
function startsResponse(item: VisibleTurnItem["item"]): boolean {
  if (item.type === "notification") return true;
  return (
    item.type === "user_message" &&
    item.inputIntent !== "steer" &&
    item.inputIntent !== "promoted_queued_to_steer" &&
    !(item.inputIntent === "queued_turn" && item.status === "pending")
  );
}

/** The line is one sentence, and it reruns on every streamed token: reading the whole reply
    each time cost ~30× more on a 20k-character reply (measured). */
const THOUGHT_HEAD = 400;

/**
 * The current response's latest thought, as the thread's working line reads it (its first
 * sentence, or its bold heading); else the command it is running ("Running vp"). Null before
 * either arrives.
 */
export function botThreadsRowLiveLine(items: ReadonlyArray<VisibleTurnItem>): string | null {
  let command: string | null = null;
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const { item } = items[index]!;
    if (startsResponse(item)) break;
    if (item.type === "assistant_message" || item.type === "reasoning") {
      const thought = forkStatusThought(liveThoughtLine(item.text.slice(0, THOUGHT_HEAD)));
      if (thought !== null) return thought;
    } else if (command === null && item.type === "command_execution" && item.status === "running") {
      const program = commandProgramName(item.input);
      if (program !== null) command = `Running ${program}`;
    }
  }
  return command;
}
