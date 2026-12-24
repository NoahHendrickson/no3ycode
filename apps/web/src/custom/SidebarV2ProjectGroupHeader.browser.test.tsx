import type { ReactNode } from "react";
import { expect, it } from "vite-plus/test";

import "~/index.css";

import { render } from "../../test/render";
import { SidebarV2ProjectGroupHeader } from "./SidebarV2ProjectGroupHeader";
import { SIDEBAR_V2_CARD_ALIGNMENT_PX } from "./sidebarV2CardAlignment";
import { SprintTileMark } from "./sprints/SprintTile";

const header = (label: string, tile?: ReactNode) => (
  <SidebarV2ProjectGroupHeader
    label={label}
    tile={tile}
    projectKey={label}
    reorderable={false}
    isFirst
    afterOpenSection={false}
    collapsed={false}
    onToggleCollapsed={() => {}}
  />
);

it("draws a folder's tile where the folder icon was, moving nothing", async () => {
  await using screen = await render(
    <ul className="w-60">
      {header("No folder")}
      {header(
        "Checkout",
        <SprintTileMark
          tile={{ kind: "monogram", color: "#6a7fd8" }}
          monogram="CT"
          size={SIDEBAR_V2_CARD_ALIGNMENT_PX.headerTile}
        />,
      )}
    </ul>,
  );
  const [plain, tiled] = screen.getByTestId("sidebar-v2-project-group-header").elements();
  const label = (row: Element) => row.querySelector("[role=heading]")!.getBoundingClientRect();
  expect(tiled!.getBoundingClientRect().height).toBe(plain!.getBoundingClientRect().height);
  expect(label(tiled!).x).toBe(label(plain!).x);
  expect(plain!.querySelector("[data-fork-sprint-tile]")).toBeNull();

  const tile = tiled!.querySelector<HTMLElement>("[data-fork-sprint-tile]")!;
  await expect.element(tile).toBeVisible();
  await screen.getByRole("button", { name: "Collapse Checkout" }).hover();
  await expect.element(tile).not.toBeVisible();
});
