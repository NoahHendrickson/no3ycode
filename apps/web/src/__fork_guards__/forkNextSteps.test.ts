// @effect-diagnostics nodeBuiltinImport:off
/**
 * Fork guard — see `.fork/customizations.yaml#fork-next-steps`. A sync that drops a hook point
 * leaves agents offering steps nobody sees.
 */
import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

describe("fork guard: fork-next-steps", () => {
  it("draws the offer under the last reply of a settled turn, or the tool calls after it", () => {
    expect(readSibling("../components/chat/TimelineAssistantRows.tsx")).toContain(
      "\n      <ForkReplyNextSteps runId={row.message.runId} />",
    );
    expect(readSibling("../components/chat/TimelineAssistantRows.tsx")).toContain(
      "{row.showAssistantMeta ? <ForkReplyNextSteps runId={row.message.runId} /> : null}",
    );
  });

  it("draws both offers on the phone, above the reply's actions", () => {
    expect(readSibling("../../../mobile/src/features/threads/ThreadFeed.tsx")).toMatch(
      /\{showAssistantMeta \? \(\s*<No3yNextSteps[\s\S]{0,600}<ReplyActionsReveal/u,
    );
    expect(readSibling("../../../mobile/fork/No3yThreadHookRow.tsx")).toContain(
      "{row.offers ? <No3yNextSteps {...row.thread} /> : null}",
    );
  });

  it("serves the tool and keeps its call loaded in a long turn", () => {
    const server = "../../../server/src";
    expect(readSibling(`${server}/mcp/toolkits/message/tools.ts`)).toContain(
      "  ForkOfferNextStepsTool,",
    );
    expect(readSibling(`${server}/orchestration-v2/ProjectionStore.ts`)).toContain(
      "send.to.user|offer.next.steps",
    );
  });
});
