import type { ForkTurnFoldSummary } from "./forkTurnFoldSummary.logic";

/** A finished turn's fold label: what it did, cut to one line, and its time, which always shows.
    See `.fork/customizations.yaml#fork-turn-fold-summary`. */
export function ForkTurnFoldLabel({
  summary,
  error,
}: {
  summary: ForkTurnFoldSummary;
  error: string | null;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="truncate">{summary.text}</span>
      {summary.duration !== null ? <span className="shrink-0">· {summary.duration}</span> : null}
      {error ? <span className="shrink-0">· {error}</span> : null}
    </span>
  );
}
