// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-composer-approval-notice`.
 *
 * Pending approvals answer from a question card above the composer, not from
 * upstream's inline timeline row. A subagent's approval wears the same card.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

function read(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const chatView = read("../components/ChatView.tsx");
const composer = read("../components/chat/ChatComposer.tsx");
const card = read("../custom/ForkApprovalCard.tsx");
const subagents = read("../overrides/components/chat/ChildThreadApprovals.tsx");
const actions = read("../components/chat/ComposerPendingApprovalActions.tsx");
const theme = read("../theme.custom.css");

describe("fork-composer-approval-notice", () => {
  it("answers only from the composer while the timeline still knows the run is waiting", () => {
    const timelineTag = chatView.slice(chatView.indexOf("<ThreadTimeline"));
    const timelineProps = timelineTag.slice(0, timelineTag.indexOf("/>"));
    // The real list keeps the timeline's waiting state; without a responder its row is read-only.
    expect(timelineProps).toContain("pendingApprovals={pendingApprovals}");
    expect(timelineProps).not.toContain("onRespondToApproval=");
    expect(chatView).toContain("onRespondToApproval={onRespondToApprovalStable}");
  });

  it("declines on send only the approval the card shows", () => {
    expect(composer).toContain(
      "shownPendingApprovalIds: activePendingApproval ? [activePendingApproval.requestId] : [],",
    );
  });

  it("draws every approval in the question card's frame, its command through ApprovalText", () => {
    expect(composer).toMatch(
      /const hasBlockingComposerTopDrawer =\s+activePendingApproval !== null \|\| pendingUserInputs\.length > 0;/u,
    );
    expect(composer).toContain("<ForkApprovalCard");
    expect(subagents).toContain("<ForkApprovalCard");
    expect(card).toContain("<ForkQuestionCard");
    // Names characters a screen would not draw, and says when a command runs past its box.
    expect(card).toContain("<ApprovalText");
  });

  it("leads the card with Approve in DOM order, not by CSS order", () => {
    expect(card).toMatch(/<ComposerPendingApprovalActions[^/]*\bacceptFirst\b/u);
    expect(actions).toContain("if (acceptFirst) {");
    expect(theme).not.toContain("[data-approval-decision");
  });
});
