/**
 * A bot's work reports in the web timeline — see `.fork/customizations.yaml#fork-thread-launch-cards`.
 * The reading itself is client-runtime forkWorkReports (shared with iOS); this reads a timeline
 * entry's notification through it.
 */
import {
  type ForkWorkReport,
  forkDelegatedQuestionOf,
  forkWorkReportOf,
} from "@t3tools/client-runtime/fork-work-reports";

import { notificationChildThreadId } from "@t3tools/client-runtime/state/thread-execution";

import type { TimelineEntry, WorkLogEntry } from "~/session-logic";

/** A delegated child's "finished" notice entry, which wakes a coordinator once the child is done. */
export function isForkDelegatedCompletionReport(entry: TimelineEntry): boolean {
  if (entry.kind !== "work" || entry.entry.itemType !== "notification") return false;
  const item = entry.entry.projectedItem?.item;
  return (
    item?.type === "notification" &&
    item.source.kind === "delegated_task" &&
    item.outcome === "completed" &&
    forkDelegatedQuestionOf(item) === null
  );
}

/** A delegated child's question notice entry, which carries a coordinator's question card. */
export function isForkDelegatedQuestionReport(entry: TimelineEntry): boolean {
  if (entry.kind !== "work" || entry.entry.itemType !== "notification") return false;
  const item = entry.entry.projectedItem?.item;
  return item?.type === "notification" && forkDelegatedQuestionOf(item) !== null;
}

/** A work log entry read as a work report: null for anything but a report's notification. A
    delegated child's notice is its own row, never a report. */
export function forkWorkReportOfWorkEntry(entry: WorkLogEntry): ForkWorkReport | null {
  if (entry.itemType !== "notification") return null;
  const item = entry.projectedItem?.item;
  const source = item?.type === "notification" ? item.source : undefined;
  if (source !== undefined && notificationChildThreadId(source) !== undefined) return null;
  return forkWorkReportOf({ id: entry.id, summary: entry.label, source });
}

/** A timeline entry read as a work report: null for anything but a report's notification. */
export function forkWorkReportOfEntry(entry: TimelineEntry): ForkWorkReport | null {
  return entry.kind === "work" ? forkWorkReportOfWorkEntry(entry.entry) : null;
}

/** A work report of a thread's question or approval, which carries the card the owner answers on. */
export function isForkWorkRequestReport(entry: TimelineEntry): boolean {
  return forkWorkReportOfEntry(entry)?.requestKind != null;
}
