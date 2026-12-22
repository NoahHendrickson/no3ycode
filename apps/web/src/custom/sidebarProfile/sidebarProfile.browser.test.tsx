/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English (fork-i18n-catalog)) */
import { describe, expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { useForkSidebarMode } from "../chatMode";
import { useSidebarProfile } from "./sidebarProfile";
import { useSidebarProfileSwitch } from "./useSidebarProfileSwitch";

function Footer() {
  const profileSwitch = useSidebarProfileSwitch();
  const [, setMode] = useForkSidebarMode();
  return (
    <>
      {profileSwitch ? (
        <button type="button" onClick={profileSwitch.onClick}>
          {profileSwitch.label}
        </button>
      ) : null}
      <button type="button" onClick={() => setMode("chat")}>
        Chat
      </button>
    </>
  );
}

function List() {
  const [profile] = useSidebarProfile();
  return <output>{profile}</output>;
}

const App = () => (
  <>
    <Footer />
    <List />
  </>
);

describe("sidebar profile", () => {
  it("starts on Projects, switches the list with the footer, and is remembered", async () => {
    using storage = new DisposableStack();
    storage.defer(() => localStorage.clear());
    {
      await using screen = await render(<App />);
      await expect.element(screen.getByRole("status")).toHaveTextContent("projects");
      await screen.getByRole("button", { name: "Show threads only" }).click();
      await expect.element(screen.getByRole("status")).toHaveTextContent("threads");
    }
    await using screen = await render(<App />);
    await expect.element(screen.getByRole("status")).toHaveTextContent("threads");
    await screen.getByRole("button", { name: "Show projects" }).click();
    await expect.element(screen.getByRole("status")).toHaveTextContent("projects");

    await screen.getByRole("button", { name: "Chat" }).click();
    await expect.element(screen.getByRole("button", { name: /^Show/u })).not.toBeInTheDocument();
  });
});
