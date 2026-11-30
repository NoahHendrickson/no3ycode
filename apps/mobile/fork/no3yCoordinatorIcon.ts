import WorkflowSquare10Icon from "@hugeicons/core-free-icons/WorkflowSquare10Icon";

import type { HugeIconData } from "./HugeIcon";

// The coordinator glyph (kit icon/coordinator): workflow-square-10 with its top node filled, as
// web's CoordinatorIcon in custom/icons/lucide-hugeicons.tsx.
export const No3yCoordinatorIcon: HugeIconData = WorkflowSquare10Icon.map(([tag, attrs]) => [
  tag,
  attrs.key === "0" ? { ...attrs, fill: "currentColor" } : attrs,
]);
