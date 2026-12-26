/**
 * Fork guard — see `.fork/customizations.yaml#fork-transcript-spacing`.
 *
 * The transcript's one-line rows come from upstream's WorkLogLine and from fork components, so
 * their icon and label columns drift apart whenever either side restyles its own row.
 */
import type { LegendListRef } from "@legendapp/list/react";
import { EnvironmentId, MessageId, RunId } from "@t3tools/contracts/baseSchemas";
import * as Atom from "effect/reactivity/Atom";
import { createRef } from "react";
import { expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { MessagesTimeline } from "~/components/chat/MessagesTimeline";
import { environmentThreadDetails } from "~/state/threads";
import { render } from "../../test/render";

const createdAt = "2026-03-17T19:12:28.000Z";
const runId = RunId.make("run-1");

const work = (id: string, label: string, entry: object = { itemType: "command_execution" }) => ({
  id,
  kind: "work",
  createdAt,
  entry: { id, createdAt, runId, tone: "tool", label, ...entry },
});
const reply = (id: string, text: string) => ({
  id,
  kind: "message",
  createdAt,
  message: {
    id: MessageId.make(id),
    role: "assistant",
    text,
    runId,
    createdAt,
    updatedAt: createdAt,
    streaming: false,
  },
});
const subagent = (id: string, title: string) => ({
  id,
  kind: "event",
  createdAt,
  projectedItem: {
    position: 0,
    visibility: "local",
    sourceThreadId: "thread-1",
    sourceItemId: id,
    item: {
      id,
      type: "subagent",
      threadId: "thread-1",
      runId,
      subagentId: id,
      status: "running",
      origin: "app_owned",
      driver: "codex",
      providerInstanceId: "codex",
      childThreadId: `${id}-thread`,
      model: "gpt-6.3-astra",
      title,
      prompt: title,
      result: null,
      startedAt: null,
      completedAt: null,
      updatedAt: {},
    },
  },
});

const left = (element: Element | null | undefined) => {
  if (!element) throw new Error("Missing row part");
  const range = document.createRange();
  range.selectNodeContents(element);
  return range.getBoundingClientRect().left;
};
const centre = (element: Element | null | undefined) => {
  if (!element) throw new Error("Missing row icon");
  const box = element.getBoundingClientRect();
  return box.left + box.width / 2;
};

it("lines up tool rows, subagent lines and the live line on one icon and one label column", async () => {
  using _threadOutlineAtom = vi
    .spyOn(environmentThreadDetails, "threadOutlineAtom")
    .mockReturnValue(Atom.make({ projection: { subagents: [] } }) as never);
  const container = document.createElement("div");
  container.style.cssText = "height: 480px; width: 900px; display: flex; flex-direction: column;";
  await using _screen = await render(
    <MessagesTimeline
      isWorking
      runningRunId={runId}
      activeTurnStartedAt={createdAt}
      listRef={createRef<LegendListRef | null>()}
      latestRun={null}
      turnDiffSummaries={[]}
      runs={[]}
      routeThreadKey="environment-local:thread-columns"
      onOpenThread={() => {}}
      onForkFromRun={async () => {}}
      supportsConversationRollback={false}
      onRevertToTurnCount={() => {}}
      isRevertingCheckpoint={false}
      onImageExpand={() => {}}
      activeThreadEnvironmentId={EnvironmentId.make("environment-local")}
      markdownCwd={undefined}
      resolvedTheme="light"
      timestampFormat="locale"
      workspaceRoot={undefined}
      anchorMessageId={null}
      onAnchorReady={() => {}}
      onAnchorSizeChanged={() => {}}
      contentInsetEndAdjustment={0}
      emptyPlaceholderInset={0}
      liveFollowEnabled
      onIsAtEndChange={() => {}}
      timelineEntries={
        [
          work("compaction", "Context compacted", { sourceActivityKind: "context-compaction" }),
          work("read", "Read the sync rules"),
          reply("reply", "Both halves are clean. I'm freezing the baselines for review next."),
          work("run", "Ran the checks"),
          subagent("review-a", "Astra review: composer chips"),
          work("stamps", "Read the current stamps"),
          subagent("review-b", "Astra review: sidebar sections"),
        ] as never
      }
    />,
    { container },
  );
  await vi.waitFor(() => {
    expect(container.querySelectorAll("[data-fork-subagent-start]")).toHaveLength(2);
    expect(container.querySelector("[data-fork-status-line]")).not.toBeNull();
  });

  const tool = container.querySelector('[data-timeline-row-kind^="work"] .text-secondary-label');
  const toolIcon = tool?.parentElement?.querySelector("svg");
  const line = container.querySelector("[data-fork-subagent-start] button");
  const live = container.querySelector("[data-fork-status-line]");
  const labels = [tool, line?.children[1], live?.firstElementChild].map(left);
  const icons = [toolIcon, line?.children[0], live?.previousElementSibling].map(centre);
  for (const label of labels) expect(label).toBeCloseTo(labels[0]!, 0);
  for (const icon of icons) expect(icon).toBeCloseTo(icons[0]!, 0);
});
