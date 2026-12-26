/**
 * The subagents chip's mark — see `.fork/customizations.yaml#fork-composer-shell`.
 * Hugeicons' Cells outline with a fill that travels cell to cell, clockwise. Each cell's fill
 * is its own <svg>, so ComposerShell.css fades whole elements, which the compositor runs.
 */
import { CELLS_GLYPH, HugeGlyph } from "./icons/lucide-hugeicons";

export function SubagentCellsMark() {
  return (
    <>
      <HugeGlyph data={CELLS_GLYPH} filled={false} />
      {CELLS_GLYPH.map(([, { d }], index) => (
        <svg key={String(d)} data-fork-cell-fill={index} viewBox="0 0 24 24" fill="currentColor">
          <path d={String(d)} />
        </svg>
      ))}
    </>
  );
}
