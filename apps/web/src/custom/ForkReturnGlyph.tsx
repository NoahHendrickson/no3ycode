/**
 * The return arrow the fork's send button carries in place of upstream's up
 * arrow — see `.fork/customizations.yaml#fork-composer-shell`. Uses Hugeicons'
 * `CornerDownLeftIcon` at 1.875, which theme.custom.css's 16px send glyph draws at
 * the kit's 1.25px `icon/stroke-16`. Shared by the open composer's send and the collapsed
 * phone row's.
 */
import { CornerDownLeftIcon } from "./icons/lucide-hugeicons";

export function ForkReturnGlyph() {
  return <CornerDownLeftIcon className="size-3.5" strokeWidth={1.875} aria-hidden="true" />;
}
