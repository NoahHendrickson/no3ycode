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
  it("draws the offer under a settled reply, from the timeline's entries", () => {
    expect(readSibling("../components/chat/ThreadTimeline.tsx")).toContain(
      "<ForkNextStepsProvider",
    );
    expect(readSibling("../components/chat/TimelineAssistantRows.tsx")).toContain(
      "{row.assistantCopyStreaming ? null : <ForkReplyNextSteps messageId={row.message.id} />}",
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
