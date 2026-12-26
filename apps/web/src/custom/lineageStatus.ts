/**
 * How a row in the thread details' Lineage shows its status — see
 * `.fork/customizations.yaml#fork-lineage-status`.
 */
import { normalizeSubagentStatus } from "@t3tools/client-runtime/state/thread-subagents";
import type { SidebarV2TopStatusMark } from "./SidebarV2StatusIndicator";

/** What a Lineage row and the heading's summary say an agent is doing. */
export function lineageAgentStatus(
  status: string | null | undefined,
  parked = false,
): string | null {
  // A parked agent is idle but alive; any other that goes idle has finished its turn.
  if (parked) return "waiting";
  return status === "idle" ? "completed" : (status ?? null);
}

/** The sidebar's mark for running, finished or failed work; the rest say it in a word. */
export function lineageStatusMark(
  status: string | null | undefined,
  label: string,
): SidebarV2TopStatusMark | null {
  switch (normalizeSubagentStatus(status)) {
    case "running":
      return { label, mark: "working" };
    case "completed":
      return { label, mark: "dot", tone: "done" };
    case "failed":
      return { label, mark: "dot", tone: "failed" };
    default:
      return null;
  }
}

const WORDED = new Set<string>(["pending", "waiting", "cancelled", "interrupted"]);

/** How long a queued, waiting or stopped agent has been at it says nothing, so only its word shows. */
export function lineageStatusReplacesTime(status: string | null | undefined): boolean {
  return WORDED.has(normalizeSubagentStatus(status));
}
