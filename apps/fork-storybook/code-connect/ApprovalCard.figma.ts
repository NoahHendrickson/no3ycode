// url=https://www.figma.com/design/kUDQTOR0ndxERlBCqgy3nk/no3y-code-%E2%80%94-Basic-UI-kit?node-id=318-654
// source=https://github.com/NoahHendrickson/no3ycode/blob/custom/apps/web/src/custom/ForkApprovalCard.tsx
// component=ForkApprovalCard
import figma from "figma";

const state = figma.selectedInstance.getEnum("State", {
  Default: "default",
  Responding: "responding",
  Gone: "gone",
});

// Gone comes from the approval's own responseCapability.
export default {
  example: figma.tsx`<ForkApprovalCard
  approval={approval}
  pendingCount={pendingCount}
  disabled={false}
  isResponding={${state === "responding" ? "true" : "false"}}
  onRespondToApproval={onRespondToApproval}
/>`,
  imports: ['import { ForkApprovalCard } from "~/custom/ForkApprovalCard";'],
  id: "approval-card",
};
