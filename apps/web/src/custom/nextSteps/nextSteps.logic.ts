/**
 * The open offers of next steps in a conversation, read from its timeline entries — see
 * `.fork/customizations.yaml#fork-next-steps`.
 */
import type { ForkNextSteps, ForkNextStepsOffer, RunId, ThreadId } from "@t3tools/contracts";
import { forkNextStepsFromToolItem } from "@t3tools/shared/forkNextSteps";

import type { TimelineEntry } from "~/session-logic";

import { forkWorkReportOfWorkEntry } from "../forkWorkReports";

export interface ConversationNextSteps {
  /** The conversation's own offer, under the last reply of the turn that made it. */
  readonly own: {
    readonly id: string;
    readonly messageId: string;
    readonly steps: ForkNextSteps;
  } | null;
  /** Each thread's offer, as its latest finished work report carries it. */
  readonly threads: Readonly<
    Record<ThreadId, { readonly reportKey: string; readonly offer: ForkNextStepsOffer }>
  >;
}

export const NO_NEXT_STEPS: ConversationNextSteps = { own: null, threads: {} };

/** The latest offer `threadId` itself made, unless someone has written to it since. A wake (a
    thread's report, a check) is no message, so it leaves the offer up. */
function ownNextSteps(
  entries: ReadonlyArray<TimelineEntry>,
  threadId: ThreadId,
): ConversationNextSteps["own"] {
  const lastReplyOf = new Map<RunId, string>();
  let offer: {
    readonly id: string;
    readonly runId: RunId;
    readonly steps: ForkNextSteps;
  } | null = null;
  for (let at = entries.length - 1; at >= 0; at -= 1) {
    const entry = entries[at]!;
    if (entry.kind === "message") {
      const { role, runId, id } = entry.message;
      if (role === "user") return null;
      if (role === "assistant" && runId !== null && !lastReplyOf.has(runId)) {
        lastReplyOf.set(runId, id);
      }
    } else if (offer === null && entry.kind === "work") {
      const projected = entry.entry.projectedItem;
      // A fork also shows its source's items, whose offers are not its own.
      if (projected?.item.type !== "dynamic_tool" || projected.sourceThreadId !== threadId) {
        continue;
      }
      const steps = forkNextStepsFromToolItem(projected.item);
      if (steps !== null && projected.item.runId !== null) {
        offer = { id: projected.item.id, runId: projected.item.runId, steps };
      }
    }
    const messageId = offer === null ? undefined : lastReplyOf.get(offer.runId);
    if (offer !== null && messageId !== undefined) {
      return { id: offer.id, messageId, steps: offer.steps };
    }
  }
  return null;
}

function threadNextSteps(entries: ReadonlyArray<TimelineEntry>): ConversationNextSteps["threads"] {
  const threads: Record<ThreadId, ConversationNextSteps["threads"][ThreadId]> = {};
  for (const entry of entries) {
    if (entry.kind !== "work") continue;
    const report = forkWorkReportOfWorkEntry(entry.entry);
    if (report === null || report.threadId === null || report.requestKind !== null) continue;
    if (report.nextSteps === undefined) delete threads[report.threadId];
    else threads[report.threadId] = { reportKey: report.key, offer: report.nextSteps };
  }
  return threads;
}

/** The conversation's offers as one string, "" for none: it stays equal while they do, so a
    streamed delta re-renders no reply. */
export function nextStepsKey(
  entries: ReadonlyArray<TimelineEntry>,
  threadId: ThreadId | null,
): string {
  if (threadId === null) return "";
  const own = ownNextSteps(entries, threadId);
  const threads = threadNextSteps(entries);
  return own === null && Object.keys(threads).length === 0 ? "" : JSON.stringify({ own, threads });
}

/** nextStepsKey read back. */
export function readNextStepsKey(key: string): ConversationNextSteps {
  return key === "" ? NO_NEXT_STEPS : (JSON.parse(key) as ConversationNextSteps);
}
