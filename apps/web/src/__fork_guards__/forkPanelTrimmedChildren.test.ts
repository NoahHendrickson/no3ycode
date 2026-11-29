// @effect-diagnostics nodeBuiltinImport:off
/** Fork guard — see `.fork/customizations.yaml#fork-panel-trimmed-children`. */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const read = (path: string) =>
  NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(path, import.meta.url)), "utf8");

describe("fork guard: fork-panel-trimmed-children", () => {
  it("holds the owner's family while a Threads panel lists", () => {
    const panel = read("../custom/bots/BotThreadsPanel.tsx");
    const listing = panel.slice(panel.indexOf("export function useBotThreadsListing("));
    expect(listing.slice(0, listing.indexOf("\n}\n"))).toContain("useHeldBotWork(botRef);");
    expect(read("../custom/bots/useHeldBotWork.ts")).toContain(
      "threadFamilies.mount(appAtomRegistry, environmentId, threadId)",
    );
  });

  it("brings a bot's launched threads into its family read", () => {
    const store = read("../../../server/src/orchestration-v2/ProjectionStore.ts");
    const hunk = store.slice(
      store.indexOf(
        "fork:begin fork-panel-trimmed-children",
        store.indexOf("familyOf === undefined"),
      ),
    );
    expect(hunk).toContain("owner_tag.value = ${FORK_BOT_THREAD_TAG}");
    expect(hunk).toContain("tag.value = ${forkBotWorkTag(familyOf)}");
  });
});
