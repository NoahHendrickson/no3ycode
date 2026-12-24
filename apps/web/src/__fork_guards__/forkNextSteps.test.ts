// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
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

  it("keeps what waits in reach above the composer", () => {
    const chatView = readSibling("../components/ChatView.tsx");
    expect(chatView).toContain("<ForkWaitingChip");
    expect(chatView).toContain("<ForkWaitingCard");
    expect(readSibling("../components/chat/ChatComposer.tsx")).toContain("{props.forkWaitingCard}");
    const phone = readSibling("../../../mobile/src/features/threads/ThreadDetailScreen.tsx");
    expect(phone).toContain("waiting={no3yWaiting}");
    expect(phone).toContain("<No3yWaitingCard");
    expect(readSibling("../../../mobile/fork/No3yStatusPill.tsx")).toMatch(
      /waiting\.isNextStep \? \(\s*<HugeIcon icon=\{ListChecksIcon\}/u,
    );
  });

  it("tells the agent which offers are open with each message", () => {
    for (const service of ["ProviderTurnStartService", "ProviderTurnControlService"]) {
      expect(readSibling(`../../../server/src/orchestration-v2/${service}.ts`)).toContain(
        "withForkNextStepsNote(",
      );
    }
  });

  it("draws both offers on the phone, above the reply's actions", () => {
    expect(readSibling("../../../mobile/src/features/threads/ThreadFeed.tsx")).toMatch(
      /\{showAssistantMeta \? \(\s*<No3yReplyNextSteps[\s\S]{0,600}<ReplyActionsReveal/u,
    );
    expect(readSibling("../../../mobile/fork/No3yThreadHookRow.tsx")).toContain(
      "<No3yNextSteps {...row.thread} />",
    );
  });

  it("serves the tool and keeps its call loaded in a long turn", () => {
    const server = "../../../server/src";
    expect(readSibling(`${server}/mcp/toolkits/message/tools.ts`)).toContain(
      "  ForkOfferNextStepsTool,",
    );
    expect(readSibling(`${server}/orchestration-v2/ProjectionStore.ts`)).toContain(
      "send.to.user|t3.widget.set|offer.next.steps",
    );
  });

  // fork-lead-clears-cards
  it("serves a project's lead, and only it, the tool that clears outdated cards", () => {
    const server = "../../../server/src";
    expect(readSibling(`${server}/mcp/toolkits/message/tools.ts`)).toContain(
      "  ForkClearWaitingCardsTool,",
    );
    expect(readSibling(`${server}/mcp/McpHttpServer.ts`)).toContain(
      "...(forkProjectLead && { forkProjectLead }),",
    );
    expect(readSibling(`${server}/orchestration-v2/Orchestrator.ts`)).toContain(
      "yield* dispatchForkQuestionWithdraw(",
    );
  });
});
