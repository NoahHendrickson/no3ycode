/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English (fork-i18n-catalog)) */
import { describe, expect, it } from "vite-plus/test";

import { SidebarProvider } from "~/components/ui/sidebar";

import { render } from "../../../test/render";
import { useForkSidebarMode } from "../chatMode";
import { useSidebarProfile } from "./sidebarProfile";
import { SidebarProfileMenu } from "./SidebarProfileMenu";

function Sidebar() {
  const [profile] = useSidebarProfile();
  const [, setMode] = useForkSidebarMode();
  return (
    <SidebarProvider>
      <output>{profile}</output>
      <SidebarProfileMenu />
      <button type="button" onClick={() => setMode("chat")}>
        Chat
      </button>
    </SidebarProvider>
  );
}

describe("sidebar profile menu", () => {
  it("starts on Projects, sets the view, and remembers it", async () => {
    using storage = new DisposableStack();
    storage.defer(() => localStorage.clear());
    {
      await using screen = await render(<Sidebar />);
      const picked = screen.getByRole("status");
      await expect.element(picked).toHaveTextContent("projects");
      await screen.getByRole("button", { name: "Sidebar view" }).click();
      await expect.element(screen.getByRole("menu")).toBeVisible();
      await screen.getByRole("menuitemradio", { name: "Threads only" }).click();
      await expect.element(picked).toHaveTextContent("threads");
    }
    await using screen = await render(<Sidebar />);
    await expect.element(screen.getByRole("status")).toHaveTextContent("threads");

    await screen.getByRole("button", { name: "Chat" }).click();
    await expect
      .element(screen.getByRole("button", { name: "Sidebar view" }))
      .not.toBeInTheDocument();
  });
});
