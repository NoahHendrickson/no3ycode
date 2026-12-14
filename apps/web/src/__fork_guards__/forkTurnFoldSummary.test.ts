// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
/**
 * Fork guard — see `.fork/customizations.yaml#fork-turn-fold-summary`.
 *
 * A finished turn's fold row says what the turn did ("Changed 1 file · 20s") instead of only
 * "Worked for 20s", and keeps upstream's label when there is nothing to name or you stopped it.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { deriveMessagesTimelineRows } from "../components/chat/MessagesTimeline.logic";

type Input = Parameters<typeof deriveMessagesTimelineRows>[0];

const at = (second: number) => `2026-01-01T00:00:${String(second).padStart(2, "0")}Z`;
const message = (id: string, role: "user" | "assistant", second: number) => ({
  id: `${id}-entry`,
  kind: "message" as const,
  createdAt: at(second),
  message: {
    id: id as never,
    role,
    text: id,
    runId: "turn-1" as never,
    createdAt: at(second),
    updatedAt: at(second),
    streaming: false,
  },
});
const work = (fields: Record<string, unknown>) => ({
  id: "work-entry",
  kind: "work" as const,
  createdAt: at(8),
  entry: { id: "work-1", createdAt: at(8), runId: "turn-1" as never, tone: "tool", ...fields },
});

function fold(entry: ReturnType<typeof work>, latestRun?: Input["latestRun"]) {
  const rows = deriveMessagesTimelineRows({
    timelineEntries: [
      message("user-1", "user", 0),
      entry,
      message("assistant-1", "assistant", 20),
    ] as Input["timelineEntries"],
    isWorking: false,
    activeTurnStartedAt: null,
    turnDiffSummaries: [],
    supportsConversationRollback: false,
    ...(latestRun ? { latestRun } : {}),
  });
  return rows.find((row) => row.kind === "turn-fold");
}

const edit = work({ itemType: "file_change", label: "Changed a.ts", changedFiles: ["a.ts"] });

describe("fork guard: fork-turn-fold-summary", () => {
  it("names what a finished turn did and keeps its time", () => {
    expect(fold(edit)).toMatchObject({
      label: "Worked for 20s",
      forkSummary: { text: "Changed 1 file", duration: "20s" },
    });
  });

  it("keeps upstream's label with nothing to name, or for a turn you stopped", () => {
    const thought = work({
      itemType: "reasoning",
      tone: "thinking",
      label: "Thinking",
      detail: "Hmm.",
    });
    expect(fold(thought)).toMatchObject({ label: "Worked for 20s" });
    expect(fold(thought)).not.toHaveProperty("forkSummary");
    const stopped = fold(edit, {
      runId: "turn-1" as never,
      status: "interrupted",
      startedAt: at(0),
      completedAt: at(20),
    } as Input["latestRun"]);
    expect(stopped).toMatchObject({ label: "You stopped after 20s" });
    expect(stopped).not.toHaveProperty("forkSummary");
  });

  it("renders the summary on the fold row", () => {
    const timeline = NodeFS.readFileSync(
      NodeURL.fileURLToPath(new URL("../components/chat/MessagesTimeline.tsx", import.meta.url)),
      "utf8",
    );
    const foldRow = /function TurnFoldTimelineRow\([\s\S]*?\n\}/u.exec(timeline)?.[0];
    expect(foldRow).toMatch(
      /<ForkTurnFoldLabel label=\{row\.label\} summary=\{row\.forkSummary\}/u,
    );
    expect(foldRow).toContain("<WorkDisclosure");
    const workRows = NodeFS.readFileSync(
      NodeURL.fileURLToPath(
        new URL("../components/chat/TimelineWorkGroupRows.tsx", import.meta.url),
      ),
      "utf8",
    );
    expect(workRows).toMatch(
      /function WorkDisclosure[\s\S]*?className="flex min-w-0 cursor-pointer/u,
    );
    const feed = NodeFS.readFileSync(
      NodeURL.fileURLToPath(
        new URL("../../../mobile/src/features/threads/ThreadFeed.tsx", import.meta.url),
      ),
      "utf8",
    );
    expect(feed).toMatch(/<No3yTurnFoldLabel[\s\S]{0,120}summary=\{entry\.forkSummary\}/u);
  });
});
