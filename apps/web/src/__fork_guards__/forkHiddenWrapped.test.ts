// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-hidden-wrapped`. A sync that takes upstream's
 * side of one of these files brings that way into Wrapped back.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { FORK_SHOWS_WRAPPED } from "@t3tools/client-runtime/state/wrapped-notice";
import { describe, expect, it } from "vite-plus/test";

describe("fork-hidden-wrapped", () => {
  it.each([
    "apps/web/src/components/sidebar/SidebarChrome.tsx",
    "apps/web/src/components/CommandPalette.tsx",
    "apps/web/src/components/chat/useComposerMenuItems.ts",
    "apps/mobile/src/features/keyboard/CommandPalette.tsx",
    "apps/mobile/src/features/threads/ThreadComposer.tsx",
    "apps/mobile/src/features/usage/UsageRouteScreen.tsx",
    "apps/mobile-nitro/src/features/keyboard/CommandPalette.tsx",
    "apps/mobile-nitro/src/features/thread/ComposerCommandMenu.tsx",
    "apps/mobile-nitro/src/features/usage/UsageScreen.tsx",
  ])("gates the way in from %s", (path) => {
    const url = new URL(`../../../../${path}`, import.meta.url);
    expect(FORK_SHOWS_WRAPPED).toBe(false);
    expect(NodeFS.readFileSync(NodeURL.fileURLToPath(url), "utf8")).toMatch(
      /(?:if \(|\{|\.\.\.\()FORK_SHOWS_WRAPPED/u,
    );
  });
});
