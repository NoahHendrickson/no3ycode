/**
 * A bot's work reports in the web timeline — see `.fork/customizations.yaml#fork-thread-launch-cards`.
 * The reading itself is client-runtime forkWorkReports (shared with iOS); this reads a timeline
 * entry's notification through it.
 */
import { type ForkWorkReport, forkWorkReportOf } from "@t3tools/client-runtime/fork-work-reports";

import { notificationChildThreadId } from "@t3tools/client-runtime/state/thread-execution";

import type { WorkLogEntry } from "~/session-logic";

/** A work log entry read as a work report: null for anything but a report's notification. A
    delegated child's notice is its own row, never a report. */
export function forkWorkReportOfWorkEntry(entry: WorkLogEntry): ForkWorkReport | null {
  if (entry.itemType !== "notification") return null;
  const item = entry.projectedItem?.item;
  const source = item?.type === "notification" ? item.source : undefined;
  if (source !== undefined && notificationChildThreadId(source) !== undefined) return null;
  return forkWorkReportOf({ id: entry.id, summary: entry.label, source });
}
