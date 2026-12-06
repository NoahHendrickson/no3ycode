import type { ForkTurnFoldSummary } from "@t3tools/client-runtime/fork-turn-fold-summary";

/** A finished turn's fold label: what it did, cut to one line, and its time, which always shows.
    Without a summary it is upstream's label. See `.fork/customizations.yaml#fork-turn-fold-summary`. */
export function ForkTurnFoldLabel({
  label,
  summary,
  error,
}: {
  label: string;
  summary: ForkTurnFoldSummary | undefined;
  error: string | null;
}) {
  if (summary === undefined) {
    return (
      <span>
        {label}
        {error ? ` · ${error}` : ""}
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="truncate">{summary.text}</span>
      {summary.duration !== null ? <span className="shrink-0">· {summary.duration}</span> : null}
    </span>
  );
}
