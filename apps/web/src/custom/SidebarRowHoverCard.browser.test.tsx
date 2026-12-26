/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { SharedTooltipProvider } from "~/components/ui/shared-tooltip";
import {
  Tooltip,
  TooltipPopup,
  TooltipScrollDismissArea,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { render } from "../../test/render";
import { useSidebarRowHoverCard } from "./SidebarRowHoverCard";

function TestRow(props: {
  readonly label: string;
  readonly detail: string;
  readonly disabled?: boolean;
  readonly onOpenSplitPair?: boolean;
  readonly nestedTooltipLabel?: string;
}) {
  const hoverCard = useSidebarRowHoverCard(
    {
      render: () => <div>{props.detail}</div>,
      onOpenSplitPair: props.onOpenSplitPair === true,
    },
    props.disabled === true,
  );
  return (
    <div
      role="button"
      tabIndex={0}
      data-fork-thread-row=""
      className="flex w-52 items-center justify-between px-2 py-1 text-left"
      {...hoverCard}
    >
      <span>{props.label}</span>
      {props.nestedTooltipLabel ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button type="button" className="px-1">
                {props.nestedTooltipLabel}
              </button>
            }
          />
          <TooltipPopup side="top">{`${props.nestedTooltipLabel} tip`}</TooltipPopup>
        </Tooltip>
      ) : null}
    </div>
  );
}

function Harness(props: {
  readonly rows: ReadonlyArray<{
    readonly label: string;
    readonly detail: string;
    readonly disabled?: boolean;
    readonly onOpenSplitPair?: boolean;
    readonly nestedTooltipLabel?: string;
  }>;
}) {
  return (
    <SharedTooltipProvider>
      <TooltipScrollDismissArea data-testid="scroll-area" className="h-40 w-60 overflow-y-auto p-2">
        <div className="flex flex-col gap-1">
          {props.rows.map((row) => (
            <TestRow key={row.label} {...row} />
          ))}
        </div>
        <div className="h-96" />
      </TooltipScrollDismissArea>
    </SharedTooltipProvider>
  );
}

describe("SidebarRowHoverCard", () => {
  it("mounts a single shared hover card and swaps anchor, content, and row attributes across rows", async () => {
    await using screen = await render(
      <Harness
        rows={[
          { label: "Alpha thread", detail: "Alpha details" },
          { label: "Beta thread", detail: "Beta details", onOpenSplitPair: true },
        ]}
      />,
    );

    const alpha = screen.getByRole("button", { name: "Alpha thread" });
    const beta = screen.getByRole("button", { name: "Beta thread" });

    await userEvent.hover(alpha);
    await expect.element(page.getByText("Alpha details")).toBeVisible();
    const cardsAfterAlpha = document.querySelectorAll("[data-fork-row-hover-card]");
    expect(cardsAfterAlpha).toHaveLength(1);
    const popupId = cardsAfterAlpha[0]?.id;
    expect(popupId).toBeTruthy();
    expect(alpha.element().hasAttribute("data-popup-open")).toBe(true);
    expect(alpha.element().getAttribute("aria-describedby")).toBe(popupId);
    expect(cardsAfterAlpha[0]?.hasAttribute("data-fork-on-open-pair")).toBe(false);

    await userEvent.hover(beta);
    await expect.element(page.getByText("Beta details")).toBeVisible();
    const cardsAfterBeta = document.querySelectorAll("[data-fork-row-hover-card]");
    expect(cardsAfterBeta).toHaveLength(1);
    expect(alpha.element().hasAttribute("data-popup-open")).toBe(false);
    expect(alpha.element().getAttribute("aria-describedby")).toBeNull();
    expect(beta.element().hasAttribute("data-popup-open")).toBe(true);
    expect(beta.element().getAttribute("aria-describedby")).toBe(popupId);
    expect(cardsAfterBeta[0]?.hasAttribute("data-fork-on-open-pair")).toBe(true);
  });

  it("closes while hovering a nested Base UI tooltip trigger inside the row and reopens on return", async () => {
    await using screen = await render(
      <Harness
        rows={[
          { label: "Snoozeable thread", detail: "Row hover details", nestedTooltipLabel: "Snooze" },
        ]}
      />,
    );

    const rowLabel = screen.getByText("Snoozeable thread");
    const snoozeButton = screen.getByRole("button", { name: "Snooze" });

    await userEvent.hover(rowLabel);
    await expect.element(page.getByText("Row hover details")).toBeVisible();

    await userEvent.hover(snoozeButton);
    await expect.element(page.getByText("Row hover details")).not.toBeInTheDocument();
    await expect.element(page.getByText("Snooze tip")).toBeVisible();

    await userEvent.hover(rowLabel);
    await expect.element(page.getByText("Row hover details")).toBeVisible();
  });

  it("dismisses on pointerdown, scroll, Escape, and when disabled becomes true", async () => {
    function DynamicHarness() {
      const [disabled, setDisabled] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setDisabled(true)}>
            Disable row
          </button>
          <Harness rows={[{ label: "Live row", detail: "Live detail", disabled }]} />
        </div>
      );
    }

    await using screen = await render(<DynamicHarness />);
    const row = screen.getByRole("button", { name: "Live row" });

    // Scroll dismissal.
    await userEvent.hover(row);
    await expect.element(page.getByText("Live detail")).toBeVisible();
    screen.getByTestId("scroll-area").element().scrollTop = 4;
    await expect.element(page.getByText("Live detail")).not.toBeInTheDocument();

    // Pointerdown dismissal.
    await userEvent.unhover(row);
    await userEvent.hover(row);
    await expect.element(page.getByText("Live detail")).toBeVisible();
    await userEvent.click(row);
    await expect.element(page.getByText("Live detail")).not.toBeInTheDocument();

    // Escape dismissal.
    await userEvent.unhover(row);
    await userEvent.hover(row);
    await expect.element(page.getByText("Live detail")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByText("Live detail")).not.toBeInTheDocument();

    // Disabled dismissal.
    await userEvent.unhover(row);
    await userEvent.hover(row);
    await expect.element(page.getByText("Live detail")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Disable row" }));
    await expect.element(page.getByText("Live detail")).not.toBeInTheDocument();
  });

  it("opens on keyboard focus-visible and refreshes content live while open", async () => {
    function LiveUpdateHarness() {
      const [detail, setDetail] = useState("Initial detail");
      return (
        <div>
          <Harness rows={[{ label: "Keyboard row", detail }]} />
          <button type="button" onClick={() => setDetail("Updated detail")}>
            Update detail
          </button>
        </div>
      );
    }

    await using screen = await render(<LiveUpdateHarness />);
    const row = screen.getByRole("button", { name: "Keyboard row" });

    await userEvent.keyboard("{Tab}");
    await expect.element(row).toHaveFocus();
    await expect.element(page.getByText("Initial detail")).toBeVisible();

    // Triggering a state update without moving focus off the row refreshes the open card.
    const updateButton = screen.getByRole("button", { name: "Update detail" }).element();
    updateButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await expect.element(page.getByText("Updated detail")).toBeVisible();

    // A rename field handing focus back to its row leaves the card closed.
    const rowElement = row.element() as HTMLElement;
    const field = rowElement.appendChild(document.createElement("input"));
    field.focus();
    await expect.element(page.getByText("Updated detail")).not.toBeInTheDocument();
    rowElement.focus();
    field.remove();
    await expect.element(row).toHaveFocus();
    expect(document.querySelector("[data-popup-open]")).toBeNull();
    await expect.element(page.getByText("Updated detail")).not.toBeInTheDocument();
  });

  it("releases the hover card if the hovered row replaces its DOM node while staying mounted", async () => {
    function VariantFlipHarness() {
      const [slim, setSlim] = useState(false);
      const hoverCard = useSidebarRowHoverCard(
        { render: () => <div>Flipping detail</div>, onOpenSplitPair: false },
        false,
      );
      return (
        <div>
          {slim ? (
            <div key="slim" role="button" tabIndex={0} data-fork-thread-row="" {...hoverCard}>
              Slim row
            </div>
          ) : (
            <div key="card" role="button" tabIndex={0} data-fork-thread-row="" {...hoverCard}>
              Card row
            </div>
          )}
          <button type="button" onClick={() => setSlim(true)}>
            Flip variant
          </button>
        </div>
      );
    }

    await using screen = await render(
      <SharedTooltipProvider>
        <VariantFlipHarness />
      </SharedTooltipProvider>,
    );

    await userEvent.hover(screen.getByRole("button", { name: "Card row" }));
    await expect.element(page.getByText("Flipping detail")).toBeVisible();

    const flipButton = screen.getByRole("button", { name: "Flip variant" }).element();
    flipButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await expect.element(page.getByText("Flipping detail")).not.toBeInTheDocument();
  });
});
