// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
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

  it("holds a host's family wherever its conversation shows, and only a host's", () => {
    const provider = read("../custom/threadLaunchCards/ForkThreadHostProvider.tsx");
    expect(provider).toContain("useHeldBotWork(props.hostRef);");
    expect(provider).toContain(
      "{props.host === null ? null : <HeldHostFamily hostRef={props.host.hostRef} />}",
    );
    expect(read("../components/chat/ThreadTimeline.tsx")).toContain(
      "<ForkThreadHostProvider host={forkThreadHost}>",
    );
    // An embedded coordinator also needs its family to answer questions inline.
    expect(read("../components/ChatView.tsx")).toContain(
      "useIsCoordinatorThread(activeThreadRef) ? activeThreadRef : null;",
    );
  });

  it("brings a bot's launched threads into its family read", () => {
    const store = read("../../../server/src/orchestration-v2/ProjectionStore.ts");
    expect(store).toContain("...(yield* forkBotWorkFamilyRows(options)),");
    expect(store).toContain("WHERE thread_id = ${familyOf} AND tag.value = ${FORK_BOT_THREAD_TAG}");
    expect(store).toContain("WHERE value = ${forkBotWorkTag(forkBotWorkOf)}");
    // Top-level work only: subagents inherit the tag, and the panel never lists them.
    expect(store).toContain(
      "AND json_extract(t.payload_json, '$.lineage.relationshipToParent') IS NOT 'subagent'",
    );
  });
});
