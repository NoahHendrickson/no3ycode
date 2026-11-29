/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
import {
  MessageId,
  type OrchestrationV2ProjectedTurnItem,
  RunId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { botThreadsRowLiveLine } from "./botThreadsRowStatus.logic";

const threadId = ThreadId.make("thread-1");
const runId = RunId.make("run:thread:thread-1:ordinal:1");
const at = DateTime.makeUnsafe("2026-11-28T10:00:00.000Z");

type Body =
  | { readonly type: "user_message"; readonly text: string; readonly steer?: boolean }
  | { readonly type: "assistant_message"; readonly text: string }
  | { readonly type: "reasoning"; readonly text: string }
  | { readonly type: "command_execution"; readonly input: string; readonly running: boolean };

function items(...bodies: ReadonlyArray<Body>): ReadonlyArray<OrchestrationV2ProjectedTurnItem> {
  return bodies.map((body, position) => {
    const id = TurnItemId.make(`turn-item:${position}`);
    const base = {
      id,
      threadId,
      runId,
      nodeId: null,
      providerThreadId: null,
      providerTurnId: null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal: position,
      status: "completed" as const,
      title: null,
      startedAt: at,
      completedAt: null,
      updatedAt: at,
    };
    const item: OrchestrationV2ProjectedTurnItem["item"] =
      body.type === "user_message"
        ? {
            ...base,
            createdBy: "user",
            creationSource: "web",
            type: "user_message",
            messageId: MessageId.make(`message-${position}`),
            inputIntent: body.steer === true ? "steer" : "turn_start",
            text: body.text,
            attachments: [],
          }
        : body.type === "assistant_message"
          ? {
              ...base,
              type: "assistant_message",
              messageId: MessageId.make(`message-${position}`),
              text: body.text,
              streaming: true,
            }
          : body.type === "reasoning"
            ? { ...base, type: "reasoning", text: body.text, streaming: true }
            : {
                ...base,
                status: body.running ? "running" : "completed",
                type: "command_execution",
                input: body.input,
              };
    return { position, visibility: "local", sourceThreadId: threadId, sourceItemId: id, item };
  });
}

describe("botThreadsRowLiveLine", () => {
  it("reads the latest thought's first sentence, as the working line does", () => {
    expect(
      botThreadsRowLiveLine(
        items(
          { type: "user_message", text: "Fix the prompt row" },
          { type: "reasoning", text: "Reading the composer first." },
          { type: "command_execution", input: "rg PromptRow", running: false },
          {
            type: "assistant_message",
            text: "I'm looking for where the prompt row is rendered. Then I'll check its spacing.",
          },
        ),
      ),
    ).toBe("I'm looking for where the prompt row is rendered");
  });

  it("keeps the thought over a command that started after it", () => {
    expect(
      botThreadsRowLiveLine(
        items(
          { type: "user_message", text: "Run the checks" },
          { type: "reasoning", text: "**Running the checks**\n\nThe suite takes a while." },
          { type: "command_execution", input: "vp run check:changed", running: true },
        ),
      ),
    ).toBe("Running the checks");
  });

  it("names the running command until a thought arrives", () => {
    expect(
      botThreadsRowLiveLine(
        items(
          { type: "user_message", text: "Run the checks" },
          { type: "command_execution", input: "vp run check:changed", running: true },
        ),
      ),
    ).toBe("Running vp");
  });

  it("never reads past the prompt that started this response, but reads through a steer", () => {
    expect(
      botThreadsRowLiveLine(
        items(
          { type: "assistant_message", text: "Done with the first task." },
          { type: "user_message", text: "Now the second one" },
          { type: "command_execution", input: "git status", running: false },
        ),
      ),
    ).toBeNull();
    expect(
      botThreadsRowLiveLine(
        items(
          { type: "user_message", text: "Fix it" },
          { type: "assistant_message", text: "Tracing the hydration order." },
          { type: "user_message", text: "Also check mobile", steer: true },
        ),
      ),
    ).toBe("Tracing the hydration order");
  });
});
