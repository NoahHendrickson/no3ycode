/**
 * The return arrow the fork's send button carries in place of upstream's up
 * arrow — see `.fork/customizations.yaml#fork-composer-shell`. Shared by the
 * open composer's send and the collapsed phone row's.
 */
import { CornerDownLeftIcon } from "./icons/lucide-hugeicons";

/** The send button's glyph stroke: 1.875 at 16px is the kit's 1.25px `icon/stroke-16`. */
export const FORK_SEND_GLYPH_STROKE = 1.875;

export function ForkReturnGlyph() {
  return (
    <CornerDownLeftIcon
      className="size-4"
      strokeWidth={FORK_SEND_GLYPH_STROKE}
      aria-hidden="true"
    />
  );
}
