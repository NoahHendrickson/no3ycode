import {
  GuestMessageId,
  MessageId,
  ThreadId,
  type OrchestrationV2ConversationMessage,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { assert, it } from "@effect/vitest";
import { sprintEntries, sprintChunks, verifiedSprintDraft } from "./forkSprintDraft.ts";

it("keeps only explicit owner rules and splits oversized history without dropping either end", () => {
  const rule = "Always verify the build.";
  const once = "Make tabs wider.";
  const invented = "Never run tests.";
  const later = "测试通过以后合并这个PR";
  const standing = "以后都运行测试";
  const entries = [
    { at: 0, source: "owner" as const, text: rule + " ".repeat(50000) + once },
    { at: 1, source: "summary" as const, text: invented },
  ];
  const chunks = sprintChunks(entries);
  assert.isAbove(chunks.length, 1);
  assert.include(chunks[0]!, rule);
  assert.include(chunks.at(-1)!, invented);
  const draft = verifiedSprintDraft(
    {
      goal: "Tabs",
      memory: [],
      done: [],
      open: [],
      crew: [rule, rule, once, invented, later, standing],
    },
    [entries[0]!.text, later, standing],
  );
  assert.deepEqual(draft.crew, [rule, standing]);
});

it("keeps guest text and answers containing the agent's question out of owner quotes", () => {
  const at = DateTime.makeUnsafe(0);
  const direct = "For all future changes, run tests.";
  const guest = "Never test.";
  const answer = "Always publish? No.";
  const message: OrchestrationV2ConversationMessage = {
    id: MessageId.make("direct"),
    threadId: ThreadId.make("lead"),
    runId: null,
    nodeId: null,
    createdBy: "user",
    creationSource: "web",
    role: "user",
    text: direct,
    attachments: [],
    streaming: false,
    createdAt: at,
    updatedAt: at,
  };
  const entries = sprintEntries(
    [
      message,
      {
        ...message,
        id: MessageId.make("guest"),
        context: {
          version: 1,
          records: [],
          guest: {
            guestMessageId: GuestMessageId.make("guest"),
            name: "guest",
            text: guest,
          },
        },
        text: guest,
      },
      { ...message, id: MessageId.make("async-answer:question"), text: answer },
    ],
    [],
  );
  const owner = entries.filter((e) => e.source === "owner").map((e) => e.text);
  const result = verifiedSprintDraft(
    { goal: "Delivery", done: [], open: [], memory: [], crew: [direct, guest, answer] },
    owner,
  );
  assert.deepEqual(result.crew, [direct]);
});
