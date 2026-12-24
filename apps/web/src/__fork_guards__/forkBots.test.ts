// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/README.md` §4b and `.fork/customizations.yaml#fork-bots`.
 * Sprints stay out of the thread roster, unread follows the server's report, and a thread tagged
 * `bot` alone (a Petal from before they were removed) lists as an ordinary thread.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { MessageId } from "@t3tools/contracts/baseSchemas";
import { FORK_BOT_THREAD_TAG, FORK_SPRINT_TAG, forkBotWorkTag } from "@t3tools/shared/forkBotTags";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { filterSidebarV2VisibleThreads } from "../custom/forkSidebarVisibleThreads";
import {
  createThreadNotificationGate,
  type ThreadNotificationObservation,
} from "../components/ThreadNotificationCoordinator.logic";
import { botFailureSignature, createBotFailureAlerts } from "../custom/bots/botFailureAlerts";
import { botThreadsPanelBotId } from "../custom/bots/botWork";
import {
  botFolderName,
  hasUnreadBotReport,
  isBotThread,
  isListedSprint,
  isQuietBotCompletion,
} from "../custom/bots/botThreads";
import { makeThreadFixture } from "../test-fixtures";
import type { Thread } from "../types";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

const sidebar = readSibling("../components/Sidebar.tsx");
const notifications = readSibling("../components/ThreadNotificationCoordinator.tsx");
const cardStatus = readSibling("../custom/sidebarV2CardStatus.ts");
const chatView = readSibling("../components/ChatView.tsx");
const timeline = readSibling("../components/chat/MessagesTimeline.tsx");
const chatHeader = readSibling("../components/chat/ChatHeader.tsx");
const subagentProjection = readSibling(
  "../../../../packages/provider-core/src/server/subagentProjection.ts",
);

/** A bot whose shell carries `report` as its latest report, as the server fills it. */
function bot(
  id: string,
  overrides: Partial<Thread> = {},
  report?: { readonly text: string; readonly at?: string },
  extraTags: ReadonlyArray<string> = [],
): Thread {
  const thread = makeThreadFixture({ id: id as Thread["id"], ...overrides });
  return {
    ...thread,
    source: {
      ...thread.source,
      tags: [FORK_BOT_THREAD_TAG, ...extraTags],
      latestVisibleMessage:
        report === undefined
          ? null
          : {
              id: MessageId.make(`message:${id}`),
              role: "assistant",
              text: report.text,
              updatedAt:
                report.at === undefined ? thread.source.updatedAt : DateTime.makeUnsafe(report.at),
            },
    },
  };
}

describe("fork guard: fork-bots", () => {
  it("keeps bots out of the thread roster, and a sprint's work with them", () => {
    const work = (id: string, botId: string) => {
      const thread = makeThreadFixture({ id: id as Thread["id"] });
      return { ...thread, source: { ...thread.source, tags: [forkBotWorkTag(botId)] } };
    };
    const threads = [
      makeThreadFixture({ id: "mine" as Thread["id"] }),
      bot("sprint", {}, undefined, [FORK_SPRINT_TAG]),
      work("sprint-work", "sprint"),
      bot("retired", { archivedAt: "2026-11-03T00:00:00.000Z" }, undefined, [FORK_SPRINT_TAG]),
      work("retired-work", "retired"),
    ];
    expect(
      filterSidebarV2VisibleThreads(threads, null, new Set()).map((thread) => thread.id),
    ).toEqual(["mine", "retired-work"]);
    expect(isBotThread(threads[0]!.source)).toBe(false);
  });

  it("lists a `bot`-only thread, and its work, as ordinary threads", () => {
    const petal = bot("petal");
    const work = makeThreadFixture({ id: "petal-work" as Thread["id"] });
    const petalWork = { ...work, source: { ...work.source, tags: [forkBotWorkTag("petal")] } };
    expect(
      filterSidebarV2VisibleThreads([petal, petalWork], null, new Set()).map((thread) => thread.id),
    ).toEqual(["petal", "petal-work"]);
    expect(isListedSprint(petal)).toBe(false);
    // It has no Threads panel, and neither does its work.
    expect(botThreadsPanelBotId(petal, null)).toBeNull();
    expect(botThreadsPanelBotId(petalWork, petal)).toBeNull();
    const sprint = bot("sprint", {}, undefined, [FORK_SPRINT_TAG]);
    expect(botThreadsPanelBotId(sprint, null)).toBe("sprint");
  });

  it("reads unread off the server's report, the same on every device", () => {
    const mail = bot(
      "mail",
      {},
      { text: "Your rent is due Friday.", at: "2026-11-13T08:00:00.000Z" },
    );
    expect(hasUnreadBotReport(mail.source, "2026-11-13T07:00:00.000Z")).toBe(true);
    expect(hasUnreadBotReport(mail.source, "2026-11-13T08:30:00.000Z")).toBe(false);
    // Never opened reads as read, as for other threads; no report is never unread.
    expect(hasUnreadBotReport(mail.source, undefined)).toBe(false);
    expect(hasUnreadBotReport(bot("new").source, "2026-11-13T07:00:00.000Z")).toBe(false);
    expect(cardStatus).toContain("hasUnreadBotReport(thread.source, input.lastVisitedAt)");
    expect(notifications).toContain(
      "isBotThread(state.raw) && isQuietBotCompletion(state.raw, state.thread.latestRun)",
    );
  });

  it("notifies a wake that brought a report, even when it settles a step later", () => {
    const run = { requestedAt: "2026-11-13T09:00:00.000Z", startedAt: null };
    const news = bot("mail", {}, { text: "Rent is due", at: "2026-11-13T09:01:00.000Z" }).source;
    const stale = bot("mail", {}, { text: "Rent is due", at: "2026-11-13T08:01:00.000Z" }).source;
    expect(isQuietBotCompletion(news, run)).toBe(false);
    expect(isQuietBotCompletion(stale, run)).toBe(true);
    expect(isQuietBotCompletion(bot("new").source, run)).toBe(true);
    // Running, then completed with the new report while background work still runs, then settled.
    const notified: Array<string> = [];
    const gate = createThreadNotificationGate<string>((_key, kind) => notified.push(kind));
    const step = (settled: boolean, completedAt: number | null) => ({
      attention: null,
      requestId: null,
      settled,
      completedAt,
      backgroundWake: false,
    });
    const quiet = isQuietBotCompletion(news, run);
    gate.observe("mail", undefined, step(false, null), { archived: false, quiet, snoozed: false });
    gate.observe("mail", step(false, null), step(false, 1), {
      archived: false,
      quiet,
      snoozed: false,
    });
    gate.observe("mail", step(false, 1), step(true, 1), { archived: false, quiet, snoozed: false });
    expect(notified).toEqual(["completion"]);
  });

  it("alerts once for a bot that keeps failing the same way", () => {
    expect(botFailureSignature("Token expired at 2026-11-13T08:00:00Z (req 1234567)")).toBe(
      botFailureSignature("token expired at 2026-11-14T08:15:00Z (req 7654321)"),
    );
    expect(botFailureSignature("HTTP 401")).not.toBe(botFailureSignature("HTTP 429"));
    const alerts = createBotFailureAlerts<string>();
    const notified: Array<string> = [];
    const gate = createThreadNotificationGate<string>((_key, kind) => notified.push(kind));
    let prior: ThreadNotificationObservation | undefined;
    const wake = (run: string, outcome: "failed" | "completed" | "working", error?: string) => {
      const next = {
        attention: alerts.attention("bot", {
          attention: outcome === "failed" ? `${run}:failed` : null,
          failed: outcome === "failed",
          succeeded: outcome === "completed",
          error: error ?? null,
        }),
        requestId: null,
        settled: outcome === "completed",
        completedAt: outcome === "working" ? null : Number(run),
        backgroundWake: false,
      };
      gate.observe("bot", prior, next, { archived: false, quiet: true, snoozed: false });
      prior = next;
    };
    wake("0", "working");
    wake("1", "failed", "Token expired at 2026-11-13T08:00:00Z");
    wake("2", "working");
    wake("2", "failed", "Token expired at 2026-11-13T08:15:00Z");
    expect(notified).toEqual(["input"]);
    wake("3", "failed", "HTTP 429 Too Many Requests");
    expect(notified).toEqual(["input", "input"]);
    wake("4", "completed");
    wake("5", "failed", "HTTP 429 Too Many Requests");
    expect(notified).toEqual(["input", "input", "input"]);
    expect(notifications).toContain("entry.botFailures.attention(rawThread.id, {");
  });

  it("keeps the Threads section collapsible and a bot's conversation the composer alone", () => {
    expect(sidebar).not.toContain("createPortal");
    expect(sidebar).toContain('onToggleCollapsed={() => toggleListSectionCollapsed("threads")}');
    expect(sidebar).toContain("return threadsSectionCollapsed ? [] : items;");
    expect(chatView).toContain("isForkChatThread || isForkBotThread");
  });

  it("never makes a bot's subagent another bot", () => {
    expect(subagentProjection).toContain("tags: forkSubagentTags(input.parentThread.tags),");
  });

  it("deletes a new bot thread again when its tag fails", () => {
    expect(readSibling("../custom/bots/useBotThreadCreation.ts")).toContain(
      "await remove(environmentId, input.threadId);",
    );
  });

  it("gives a sprint its starters and a sprint or coordinator its header icon", () => {
    expect(timeline).toContain("<SprintEmptyConversationOr");
    expect(chatHeader).toContain("<BotHeaderIcon threadRef={activeThreadRef} />");
    expect(chatHeader).toContain("{activeProject && !isBotThread && !hideProjectBreadcrumb ? (");
  });

  it("names a bot's folder from its name and thread", () => {
    expect(botFolderName("Morning Mail!", "thread-ABCDEF12-3456")).toBe("morning-mail-ef123456");
    expect(botFolderName("邮件", "thread-ABCDEF12-3456")).toBe("ef123456");
  });
});
