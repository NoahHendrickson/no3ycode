// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-quiet-live-turn`.
 *
 * Outside Zen, a running turn's replies stay out of the transcript until it
 * ends, and the status line reads Zen's preview of them. A sync that takes
 * upstream's MessagesTimeline compiles clean and streams every reply again.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { mSource } from "gt-react";
import { describe, expect, it } from "vite-plus/test";

import {
  deriveMessagesTimelineRows,
  timelineTurnFoldRunIdsByEntryId,
} from "../components/chat/MessagesTimeline.logic";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const at = (second: number) => `2026-01-01T00:00:${String(second).padStart(2, "0")}Z`;
type Entries = Parameters<typeof deriveMessagesTimelineRows>[0]["timelineEntries"];
const message = (
  id: string,
  role: "user" | "assistant",
  second: number,
  options: { runId?: string; steer?: boolean; finalAnswer?: boolean } = {},
) => ({
  id,
  kind: "message" as const,
  createdAt: at(second),
  message: {
    id: id as never,
    role,
    text: id,
    runId: (role === "user" ? null : (options.runId ?? "turn-1")) as never,
    createdAt: at(second),
    updatedAt: at(second),
    streaming: false,
    ...(options.steer ? { inputIntent: "steer" as const } : {}),
  },
  ...(options.finalAnswer
    ? { projectedItem: { item: { type: "assistant_message", phase: "final_answer" } } as never }
    : {}),
});

describe("fork guard: fork-quiet-live-turn", () => {
  it("holds exactly the replies Zen holds while a turn runs", () => {
    const entries = [
      message("ask-0", "user", 0),
      message("earlier", "assistant", 1, { runId: "turn-0" }),
      message("ask-1", "user", 2),
      message("step", "assistant", 3),
      message("steer", "user", 4, { steer: true }),
      message("steer-answer", "assistant", 5),
      message("final", "assistant", 6, { finalAnswer: true }),
      message("revealed", "assistant", 7),
      message("tail", "assistant", 8),
    ] as unknown as Entries;
    const visible = (zen: boolean) =>
      deriveMessagesTimelineRows({
        timelineEntries: entries,
        latestRun: {
          runId: "turn-1" as never,
          status: "running",
          startedAt: at(2),
          completedAt: null,
        },
        isWorking: true,
        activeTurnStartedAt: at(2),
        turnDiffSummaries: [],
        supportsConversationRollback: false,
        revealedMessageId: "revealed" as never,
        ...(zen ? { toolCallVisibility: "zen" as const } : { forkLiveReplyHold: "all" as const }),
      }).flatMap((row) =>
        row.kind === "message" && row.message.role === "assistant" ? [row.message.id] : [],
      );
    expect(visible(false)).toEqual(visible(true));
    expect(visible(false)).toEqual(["earlier", "steer-answer", "final", "revealed"]);
  });

  it("folds the turn as soon as it ends, before the run settles", () => {
    const command = (id: string, second: number) => ({
      id,
      kind: "work" as const,
      createdAt: at(second),
      entry: {
        id,
        createdAt: at(second),
        runId: "turn-1",
        label: "Ran command",
        tone: "tool",
        itemType: "command_execution",
        toolLifecycleStatus: "completed",
      },
    });
    const entries = [
      message("ask", "user", 0),
      message("step", "assistant", 1),
      command("cmd-1", 2),
      message("step-2", "assistant", 3),
      command("cmd-2", 4),
      message("final", "assistant", 5),
    ] as unknown as Entries;
    const input = {
      timelineEntries: entries,
      latestRun: {
        runId: "turn-1" as never,
        status: "running" as const,
        startedAt: at(0),
        completedAt: null,
        turnEnded: true,
      },
      isWorking: true,
      activeTurnStartedAt: at(0),
      turnDiffSummaries: [],
      supportsConversationRollback: false,
      forkLiveReplyHold: "all" as const,
    };
    const rows = deriveMessagesTimelineRows(input).flatMap((row) =>
      row.kind === "working" ? [] : [row.id],
    );
    expect(rows).toEqual(["ask", "turn-fold:turn-1", "final"]);
    // Citations open the fold the rows draw.
    expect(timelineTurnFoldRunIdsByEntryId(input, mSource).get("step")).toBe("turn-1");
  });

  it("asks from the transcript, except while Find is open or a guest watches", () => {
    expect(readSibling("../components/chat/MessagesTimeline.tsx")).toContain(
      "forkLiveReplyHold: findActive ? undefined : forkLiveReplyHold,",
    );
    expect(readSibling("../components/chat/MessagesTimeline.tsx")).toContain(
      "const forkLiveReplyHold = forkStreamLiveReplies",
    );
    expect(readSibling("../components/chat/MessagesTimeline.tsx")).toContain(
      "forkShowLatestHeldReply: awaitingUser !== null,",
    );
    expect(readSibling("../components/chat/ReadOnlyThreadTimeline.tsx")).toContain(
      "forkStreamLiveReplies={props.forkStreamLiveReplies === true}",
    );
    expect(readSibling("../components/guest/GuestPage.tsx")).toMatch(
      /threadKey=\{`guest-\$\{shareId\}`\}[^>]*forkStreamLiveReplies/u,
    );
  });

  it("reads the live preview in every mode, not only Zen", () => {
    expect(readSibling("../components/chat/MessagesTimeline.tsx")).toContain(
      'isWorking && (toolCallVisibility === "zen" || (!findActive && !forkStreamLiveReplies))',
    );
  });
});
