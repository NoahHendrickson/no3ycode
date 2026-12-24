import type { RunId } from "@t3tools/contracts/baseSchemas";
import { turnChanges, turnHasChanges } from "@t3tools/client-runtime/state/thread-repositories";
import { useGT, plural, part } from "gt-react";
import { ChevronRightIcon } from "./icons/lucide-hugeicons";
import { DiffStatLabel } from "../components/chat/DiffStatLabel";
import type { TurnDiffSummary } from "../types";

/** A finished turn's `+N −M ›` on its "Worked for" row; opens the turn's diff. */
export function ForkTurnDiffStat({
  summary,
  onOpenTurnDiff,
}: {
  summary: TurnDiffSummary;
  onOpenTurnDiff: (runId: RunId) => void;
}) {
  const gt = useGT();
  if (!turnHasChanges(summary)) return null;
  const { totals } = turnChanges(summary);

  return (
    <button
      type="button"
      data-scroll-anchor-ignore
      onClick={() => onOpenTurnDiff(summary.runId)}
      className="flex shrink-0 cursor-pointer select-none items-center gap-1 rounded-md px-1 text-sm leading-relaxed text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
    >
      {/* The file count joins the visible +/− in the name, rather than replacing it. */}
      <span className="sr-only">
        {gt`${plural({ count: totals.count }, { one: part`${{ formatted: totals.count.toLocaleString() }} changed file`, other: part`${{ formatted: totals.count.toLocaleString() }} changed files` })}`}
      </span>
      <DiffStatLabel additions={totals.additions} deletions={totals.deletions} layout="inline" />
      <ChevronRightIcon aria-hidden className="size-3.5" />
    </button>
  );
}
