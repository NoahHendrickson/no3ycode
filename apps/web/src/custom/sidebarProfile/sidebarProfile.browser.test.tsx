/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English (fork-i18n-catalog)) */
import { describe, expect, it } from "vite-plus/test";

import { SidebarProvider } from "~/components/ui/sidebar";

import { render } from "../../../test/render";
import { useForkSidebarMode } from "../chatMode";
import { useFolderTileRows, useFolderTileSize } from "./folderTileSettings";
import { useSidebarProfile } from "./sidebarProfile";
import { SidebarProfileMenu } from "./SidebarProfileMenu";

function Sidebar() {
  const [profile] = useSidebarProfile();
  const [size] = useFolderTileSize();
  const [rows] = useFolderTileRows();
  const [, setMode] = useForkSidebarMode();
  return (
    <SidebarProvider>
      <output>{[profile, size, rows].join(" ")}</output>
      <SidebarProfileMenu />
      <button type="button" onClick={() => setMode("chat")}>
        Chat
      </button>
    </SidebarProvider>
  );
}

describe("sidebar profile menu", () => {
  it("starts on Projects, sets the view and its tiles, and remembers them", async () => {
    using storage = new DisposableStack();
    storage.defer(() => localStorage.clear());
    {
      await using screen = await render(<Sidebar />);
      const picked = screen.getByRole("status");
      await expect.element(picked).toHaveTextContent("projects medium 2");
      await screen.getByRole("button", { name: "Sidebar view" }).click();
      await expect.element(screen.getByRole("menu")).toBeVisible();
      await expect.element(screen.getByText("Tile size")).not.toBeInTheDocument();

      await screen.getByRole("menuitemradio", { name: "Threads only" }).click();
      await screen.getByTestId("sidebar-folder-tile-size-large").click();
      await screen.getByTestId("sidebar-folder-tile-rows-all").click();
      await expect.element(picked).toHaveTextContent("threads large all");
    }
    await using screen = await render(<Sidebar />);
    await expect.element(screen.getByRole("status")).toHaveTextContent("threads large all");

    await screen.getByRole("button", { name: "Chat" }).click();
    await expect
      .element(screen.getByRole("button", { name: "Sidebar view" }))
      .not.toBeInTheDocument();
  });
});
