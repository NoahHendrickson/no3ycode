import { StrictMode } from "react";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { act, render } from "../../../test/render";
import { useRightPanelStore } from "../../rightPanelStore";
import { PopoverCreateHandle } from "../ui/popover";
import { ChatCanvasContext } from "./ChatCanvasContext";
import { resolveChatCanvasLayout } from "./chatCanvasLayout";
/* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
import { otherInlinePanelsWidth } from "../../custom/bots/stagePanels";
/* fork:end fork-details-side-panel */
import { ThreadDetailsCard } from "./ThreadDetailsCard";

vi.mock(import("~/state/query"), async (original) => ({
  ...(await original()),
  useEnvironmentQuery: () => ({ data: null, error: null }) as never,
}));
const threadB: ScopedThreadRef = {
  environmentId: EnvironmentId.make("environment"),
  threadId: ThreadId.make("thread-b"),
};
const container = { width: 1200, height: 800 };
const placement = { x: 908, y: 0, right: 12, width: 280, height: 400 } as const;

function setup() {
  useRightPanelStore.setState({ threadPanelVisibilityByThreadKey: {} });
  const anchor = document.createElement("div");
  document.body.append(anchor);
  return {
    anchor: { current: anchor },
    handle: PopoverCreateHandle(),
    [Symbol.dispose]: () => anchor.remove(),
  };
}

function Card({
  threadRef,
  inline,
  fixture,
  rows = 1,
  automationRows = 0,
  serverOverflowRows = 0,
  issueListRows = 0,
  /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
  dockBody = null,
  /* fork:end fork-details-side-panel */
}: {
  threadRef: ScopedThreadRef;
  inline: boolean;
  fixture: ReturnType<typeof setup>;
  /** Rows of 100px shown at full density. Compact always takes 50px. */
  rows?: number;
  /** Rows of 100px in an automations list shown at full density. */
  automationRows?: number;
  /** Rows of 100px that expanded server lists add, which density ignores. */
  serverOverflowRows?: number;
  /** Rows of 100px that expanded linked issues add, which density ignores. */
  issueListRows?: number;
  /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
  dockBody?: HTMLElement | null;
  /* fork:end fork-details-side-panel */
}) {
  return (
    // The web root renders in StrictMode, which re-runs ref callbacks on every mount.
    <StrictMode>
      <ChatCanvasContext
        value={{
          container,
          lane: { padding: 48, minChatWidth: 640 },
          layout: resolveChatCanvasLayout({ container, preview: null }),
          previewKey: null,
          measureDetailsCard: () => {},
          detailsCardTopInset: 0,
          preferredDetailsCard: placement,
          detailsCardPlacement: inline ? placement : null,
        }}
      >
        <ThreadDetailsCard
          threadRef={threadRef}
          anchor={fixture.anchor}
          handle={fixture.handle}
          contentKey={String(rows)}
          /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
          forkDocked={inline}
          forkDockBody={dockBody}
          /* fork:end fork-details-side-panel */
        >
          {(density) => (
            <>
              <p style={{ height: density === "full" ? rows * 100 : 50 }}>
                Details for {threadRef.threadId}
              </p>
              <button type="button" aria-roledescription="sortable" aria-pressed="false">
                Grip
              </button>
              {density === "full" && automationRows > 0 ? (
                <section data-thread-automations-panel style={{ height: automationRows * 100 }} />
              ) : null}
              {density === "full" && serverOverflowRows > 0 ? (
                <div
                  data-thread-details-server-overflow
                  style={{ height: serverOverflowRows * 100 }}
                />
              ) : null}
              {issueListRows > 0 ? (
                <div data-thread-details-issue-list style={{ height: issueListRows * 100 }} />
              ) : null}
            </>
          )}
        </ThreadDetailsCard>
      </ChatCanvasContext>
    </StrictMode>
  );
}

it("reopens after a normal close", async () => {
  using fixture = setup();
  await using _screen = await render(<Card threadRef={threadB} inline={false} fixture={fixture} />);
  const setOpen = (open: boolean) =>
    act(() => useRightPanelStore.getState().setThreadPanelOpen(threadB, "popover", open));
  await setOpen(true);
  await expect.element(page.getByText("Details for thread-b")).toBeVisible();
  await setOpen(false);
  await expect.element(page.getByText("Details for thread-b")).not.toBeInTheDocument();
  await setOpen(true);
  await expect.element(page.getByText("Details for thread-b")).toBeVisible();
});

/* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
it("moves an open popover into the stage column once the stage has room", async () => {
  using fixture = setup();
  const column = document.createElement("div");
  document.body.append(column);
  await using screen = await render(<Card threadRef={threadB} inline={false} fixture={fixture} />);
  await act(() => useRightPanelStore.getState().setThreadPanelOpen(threadB, "popover", true));
  await expect.element(page.getByText("Details for thread-b")).toBeVisible();

  await screen.rerender(<Card threadRef={threadB} inline fixture={fixture} dockBody={column} />);
  await expect.poll(() => column.textContent).toContain("Details for thread-b");
  await expect.poll(() => document.querySelector("[data-thread-details-card]")).toBeNull();
  expect(useRightPanelStore.getState().threadPanelVisibilityByThreadKey).toEqual({
    "environment:thread-b": { inlineOpen: true, popoverOpen: false },
  });
  column.remove();
});

it("refuses a file dropped on the docked details, which the chat would otherwise attach", async () => {
  using fixture = setup();
  const column = document.createElement("div");
  document.body.append(column);
  const attach = vi.fn();
  await using _screen = await render(
    <div onDrop={attach}>
      <Card threadRef={threadB} inline fixture={fixture} dockBody={column} />
    </div>,
  );
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(new File(["x"], "x.txt"));
  const drop = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer });
  await expect.element(page.getByText("Details for thread-b")).toBeVisible();
  page.getByText("Details for thread-b").element().dispatchEvent(drop);
  expect(attach).not.toHaveBeenCalled();
  expect(drop.defaultPrevented).toBe(true);
  column.remove();
});

it("sizes the details against the right panel's minimum, so the two cannot trade widths", () => {
  const row = document.createElement("div");
  row.innerHTML = `
    <div data-preview-panel-mode="inline" style="width: 300px"><i data-fork-details-panel-header></i></div>
    <div data-preview-panel-mode="inline" style="width: 440px"></div>`;
  document.body.append(row);
  const [details, right] = Array.from(row.querySelectorAll<HTMLElement>(":scope > div"));
  expect(otherInlinePanelsWidth(row, details!)).toBe(360);
  expect(otherInlinePanelsWidth(row, right!)).toBe(300);

  // Beside a project's chat they count only where the row seats both.
  const projectChat = document.createElement("div");
  projectChat.dataset.previewPanelSide = "left";
  right!.replaceWith(projectChat);
  row.style.width = "1080px";
  expect(otherInlinePanelsWidth(row, projectChat, "minimum")).toBe(280);
  row.style.width = "1079px";
  expect(otherInlinePanelsWidth(row, projectChat, "minimum")).toBe(0);
  row.remove();
});
/* fork:end fork-details-side-panel */
