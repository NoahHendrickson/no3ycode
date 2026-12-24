/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
import { MessageId, RunId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { liveAnswerPreview } from "~/components/chat/MessagesTimeline.logic";
import { deriveTimelineEntriesFromVisibleTurnItems } from "~/session-logic";

import { forkStatusThought } from "../forkWorkingRowLast";
import { botThreadsRowLiveLine } from "./botThreadsRowStatus.logic";

const threadId = ThreadId.make("thread-1");
const runId = RunId.make("run:thread:thread-1:ordinal:1");
const at = DateTime.makeUnsafe("2026-11-28T10:00:00.000Z");

type Body =
  | {
      readonly type: "user_message";
      readonly text: string;
      readonly intent?: "steer" | "queued";
    }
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
            ...(body.intent === "queued" ? { status: "pending" as const } : {}),
            inputIntent:
              body.intent === "steer"
                ? "steer"
                : body.intent === "queued"
                  ? "queued_turn"
                  : "turn_start",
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

const CASES: ReadonlyArray<{
  readonly name: string;
  readonly items: ReadonlyArray<OrchestrationV2ProjectedTurnItem>;
  readonly line: string | null;
  /** The line is a thought, so the thread's working line (liveAnswerPreview) says it too. */
  readonly thought: boolean;
}> = [
  {
    name: "reads the latest thought's first sentence",
    items: items(
      { type: "user_message", text: "Fix the prompt row" },
      { type: "reasoning", text: "Reading the composer first." },
      { type: "command_execution", input: "rg PromptRow", running: false },
      {
        type: "assistant_message",
        text: "I'm looking for where the prompt row is rendered. Then I'll check its spacing.",
      },
    ),
    line: "I'm looking for where the prompt row is rendered",
    thought: true,
  },
  {
    name: "keeps the thought over a command that started after it",
    items: items(
      { type: "user_message", text: "Run the checks" },
      { type: "reasoning", text: "**Running the checks**\n\nThe suite takes a while." },
      { type: "command_execution", input: "vp run check:changed", running: true },
    ),
    line: "Running the checks",
    thought: true,
  },
  {
    name: "names the running command until a thought arrives",
    items: items(
      { type: "user_message", text: "Run the checks" },
      { type: "command_execution", input: "vp run check:changed", running: true },
    ),
    line: "Running vp",
    thought: false,
  },
  {
    name: "never reads past the prompt that started this response",
    items: items(
      { type: "assistant_message", text: "Done with the first task." },
      { type: "user_message", text: "Now the second one" },
      { type: "command_execution", input: "git status", running: false },
    ),
    line: null,
    thought: true,
  },
  {
    name: "reads through a steer",
    items: items(
      { type: "user_message", text: "Fix it" },
      { type: "assistant_message", text: "Tracing the hydration order." },
      { type: "user_message", text: "Also check mobile", intent: "steer" },
    ),
    line: "Tracing the hydration order",
    thought: true,
  },
  {
    name: "reads past a follow-up still queued",
    items: items(
      { type: "user_message", text: "Fix it" },
      { type: "assistant_message", text: "Tracing the hydration order." },
      { type: "user_message", text: "Also check mobile", intent: "queued" },
    ),
    line: "Tracing the hydration order",
    thought: true,
  },
];

describe("botThreadsRowLiveLine", () => {
  it.each(CASES)("$name", ({ items: rows, line, thought }) => {
    expect(botThreadsRowLiveLine(rows)).toBe(line);
    if (!thought) return;
    const entries = deriveTimelineEntriesFromVisibleTurnItems({
      visibleTurnItems: rows,
      optimisticMessages: [],
    });
    expect(forkStatusThought(liveAnswerPreview(entries))).toBe(line);
  });
});
