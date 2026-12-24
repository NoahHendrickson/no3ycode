import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { useBotThreadsListing } from "../custom/bots/BotThreadsPanel";

function Idle({ project }: { project: string }) {
  const { folded, toggleFolded } = useBotThreadsListing(
    scopeThreadRef(EnvironmentId.make("mac"), ThreadId.make(project)),
  );
  return <button aria-expanded={!folded.has("idle")} onClick={() => toggleFolded("idle")} />;
}

it("remembers section folds across remounts only for the project that changed them", async () => {
  {
    await using first = await render(<Idle project="first" />);
    await first.getByRole("button").click();
  }
  await using screen = await render(<Idle project="second" />);
  const idle = screen.getByRole("button");
  await expect.element(idle).toHaveAttribute("aria-expanded", "true");
  await screen.rerender(<Idle project="first" />);
  await expect.element(idle).toHaveAttribute("aria-expanded", "false");
  await idle.click();
  await expect.element(idle).toHaveAttribute("aria-expanded", "true");
});
