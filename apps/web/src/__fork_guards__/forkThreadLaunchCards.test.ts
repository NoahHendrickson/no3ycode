// @effect-diagnostics nodeBuiltinImport:off
/**
 * Fork guard — see `.fork/customizations.yaml#fork-thread-launch-cards`.
 * A `t3_thread_launch` call leaves the work stream for its own card row, outside the turn's fold.
 * A sync that drops one of the three hook points sends launches back into "Worked for".
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

describe("fork guard: fork-thread-launch-cards", () => {
  it("lifts launch calls out of the work stream before they become work rows", () => {
    const sessionLogic = readSibling("../session-logic.ts");
    const lift = sessionLogic.indexOf("forkThreadLaunchFromToolItem(item)");
    expect(lift).toBeGreaterThan(-1);
    expect(lift).toBeLessThan(sessionLogic.indexOf("STANDALONE_V2_ITEM_TYPES.has(item.type)"));
  });

  it("keeps launch rows out of the superseded-attempt fold and draws them", () => {
    const logic = readSibling("../components/chat/MessagesTimeline.logic.ts");
    expect(logic).toContain('entry.kind === "fork-thread-launch" ||');
    expect(logic).toContain('case "fork-thread-launch":');
    expect(readSibling("../components/chat/MessagesTimeline.tsx")).toContain(
      "<ForkThreadRowList listId={row.id} rows={row.launches} />",
    );
  });

  it("shows a sprint or coordinator only launches that started, once their turn ends", () => {
    expect(readSibling("../components/chat/ThreadTimeline.tsx")).toContain(
      "forkLaunchesOnlyStarted: forkThreadHost !== null,",
    );
    expect(readSibling("../session-logic.ts")).toContain(
      "(input.forkLaunchesOnlyStarted !== true || forkLaunch.threadId !== null)",
    );
    expect(readSibling("../hooks/useIncrementalTimelineEntries.ts")).toContain(
      "left.forkLaunchesOnlyStarted === right.forkLaunchesOnlyStarted",
    );
    expect(readSibling("../components/chat/MessagesTimeline.logic.ts")).toContain(
      "const timelineEntries = withoutHeldLaunches(",
    );
  });

  it("draws the panel row's pull requests with the state-coloured row PR chip and no loose stage label", () => {
    const cards = readSibling("../custom/threadLaunchCards/ForkThreadLaunchCards.tsx");
    const shellCss = readSibling("../custom/ComposerShell.css");
    expect(readSibling("../custom/bots/BotThreadRowChips.tsx")).toContain("<PullRequestRowChip");
    // The panel row's chips, from the one shared hook and list, so both rows read the same.
    expect(cards).toContain("useBotThreadRowChips(thread, threadRef.environmentId)");
    expect(readSibling("../custom/threadLaunchCards/threadCardViews.tsx")).toContain(
      "<BotThreadRowChips",
    );
    expect(readSibling("../custom/bots/BotThreadsCard.tsx")).toContain("<BotThreadRowChips");
    expect(cards).not.toContain("THREAD_PULL_REQUEST_STAGE_LABELS");
    expect(shellCss).toMatch(
      /\]\s*\[data-fork-composer-status-chip="pull-request"\]\[data-fork-pr-chip-variant="row"\]\s*\{\s*--fork-status-chip-edge:\s*none;\s*--fork-pr-chip-edge:\s*none;/u,
    );
  });

  it("draws a work report's notice as the reporting thread's row", () => {
    const row = readSibling("../components/chat/TimelineWorkEntryRow.tsx");
    expect(row).toContain("forkReportOfWorkEntry(props.workEntry, forkHost)");
    expect(row).toContain("<ForkWorkReportRow");
  });

  it("drops a launched thread's turn reports, so its row shows once", () => {
    const logic = readSibling("../components/chat/MessagesTimeline.logic.ts");
    expect(logic).toContain("forkLaunchedThreads(timelineEntries, forkHosted)");
    expect(logic).toContain("if (forkUnshownEntryIds.has(timelineEntry.id)) continue;");
  });

  it("holds a question card still while the owner answers it", () => {
    const timeline = readSibling("../components/chat/MessagesTimeline.tsx");
    expect(timeline).toContain("if (viewport) viewport.forkAnswering = forkAnsweringHold;");
    // Last in the footer, or it would push the lead's own pending approvals off screen.
    expect(timeline).toMatch(
      /<ForkAnsweringRoom rows=\{rows\} hold=\{forkAnsweringHold\} \/>\}\s*\{\/\* fork:end fork-thread-launch-cards \*\/\}\s*<\/TimelineListFooter>/u,
    );
    const follow = readSibling("../components/chat/useTimelineFollow.ts");
    // The composer growing, the footer growing and a turn's first tool each scroll to the end.
    expect(follow.match(/\bfollowEndStable\(\);/gu)).toHaveLength(3);
    expect(follow).toContain(
      "if (viewportRef.current?.forkAnswering?.held() == null) scrollToEnd();",
    );
    expect(follow).toContain(
      "if (viewportRef.current?.forkAnswering?.answers(navigation)) return;",
    );
    expect(follow).toContain("viewport.forkAnswering?.onReleased(forkResumeEndStable)");
  });

  it("hangs a turn's launches under its last reply, or the latest reply about the thread", () => {
    const logic = readSibling("../components/chat/MessagesTimeline.logic.ts");
    // Finished reports join their wake's reply (a quiet wake's, the reply before) in the same pass,
    // above the reply's actions, never above its work log or under its actions.
    expect(logic).toContain(
      "const result = placeRequestCardsAfterReplies(\n    placeThreadRowsUnderReplies(",
    );
    expect(logic).toContain("forkLaunched,");
    expect(readSibling("../components/chat/TimelineAssistantRows.tsx")).toContain(
      "<ForkThreadRowList listId={row.id} rows={row.forkThreadRows}",
    );
    // Launch rows (including moved ones) keep kind="launch" so ForkThreadReadyToMerge moves with them.
    const cards = readSibling("../custom/threadLaunchCards/ForkThreadLaunchCards.tsx");
    // Once shown, the card stays while its PR is open; Merge waits until it reads ready again.
    // Only a launch row (LaunchedThreadRow) offers the card.
    expect(cards).toContain("const ready = readyCardLink(live, readyCardsShown);");
    expect(cards).toContain("ready={live.ready !== null}");
    // A ready launch is its card, headed by the thread's row with no arm, in place of the row.
    expect(cards).toContain("<ForkThreadReadyToMerge");
    expect(cards).toContain('<ForkThreadHookRowView kind="started" arm="none"');
    // A thread the reply's text links draws no row there (owner, 2026-12-05): placement marks it.
    expect(readSibling("../../../../packages/client-runtime/src/forkTimelineCards.ts")).toContain(
      "row.linked !== true ||",
    );
    const readyCard = readSibling("../custom/threadLaunchCards/ForkThreadReadyToMerge.tsx");
    expect(readyCard).toContain("<ForkThreadReadyToMergeView");
    expect(readSibling("../custom/threadLaunchCards/threadCardViews.tsx")).toContain(
      '"w-fit max-w-xl px-3 py-2.5"',
    );
    expect(readSibling("../custom/threadLaunchCards/threadCardViews.tsx")).toContain(
      'data-fork-composer-status-chip="outline"',
    );
    expect(readyCard).not.toContain("THREAD_PULL_REQUEST_STAGE_LABELS");
    // Merge PR asks the owning thread to merge (it checks once more); the card never merges itself.
    const mergeRequests = readSibling("../custom/threadLaunchCards/mergeRequests.ts");
    expect(mergeRequests).toContain("sendForkMerges(");
    expect(mergeRequests).not.toContain("usePullRequestActionRunner");
    expect(readSibling("../../../../packages/client-runtime/src/forkMergeRequests.ts")).toContain(
      "threadMergeRequestText(",
    );
    expect(readyCard).toContain("holds={!props.ready}");
    expect(readyCard).toContain("disabled={!canSend || props.holds}");
  });

  it("tells thread rows where every launched row sits, so merge cards stand in for them", () => {
    // Without the key the rows never learn of a merge card and draw a row and a card per thread.
    expect(readSibling("../components/chat/MessagesTimeline.tsx")).toContain(
      "forkMergeCardPlacesKey(rows, activeThreadEnvironmentId);",
    );
    expect(readSibling("../components/chat/timelineRowContext.ts")).toContain(
      "forkMergeCardPlacesKey: string;",
    );
    expect(readSibling("../custom/threadLaunchCards/forkMergeCards.ts")).toContain(
      "const { forkMergeCardPlacesKey: placesKey, forkAnsweringHold: hold } = use(TimelineRowCtx);",
    );
  });

  it("answers a thread's open question or approval inline, and only inline in a sprint", () => {
    const rows = readSibling("../custom/threadLaunchCards/ForkThreadLaunchCards.tsx");
    expect(rows).toContain("<ForkThreadRequestCard");
    expect(rows).toContain("<host.AnsweredRequest");
    // Only a host answers inline (a sprint's or a coordinator's timeline).
    expect(rows).toContain(") : host === null ? (");
    expect(readSibling("../components/chat/ThreadTimeline.tsx")).toContain(
      "<ForkThreadHostProvider host={forkThreadHost}>",
    );
    expect(readSibling("../../../../packages/client-runtime/src/forkQuietTranscript.ts")).toContain(
      "(options.keepRequestReports && isRequestReport(fact))",
    );
    expect(readSibling("../components/chat/MessagesTimeline.tsx")).toContain(
      "forkHost: forkThreadHost,",
    );
  });

  it("draws a merged thread as a line of one merge strip under the reply, not as its row", () => {
    const cards = readSibling("../custom/threadLaunchCards/ForkThreadLaunchCards.tsx");
    expect(cards).toContain("useForkRowThreads(props.rows, ctx.activeThreadEnvironmentId),");
    expect(cards).toContain(
      "<ForkMergeStrip threadRefs={item.threadRefs} hostRef={ctx.threadRef} />",
    );
    expect(cards).toContain("<ForkLinkPullRequestChip thread={thread} link={link}");
    expect(readSibling("../custom/threadLaunchCards/threadCardViews.tsx")).toContain(
      'className="hidden shrink-0 pe-1 text-xs @md:inline-flex"',
    );
  });
});
