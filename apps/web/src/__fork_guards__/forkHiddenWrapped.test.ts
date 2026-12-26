// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-hidden-wrapped`. A sync can drop a gate, or
 * bring a way into Wrapped that has none.
 */

import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { FORK_SHOWS_WRAPPED } from "@t3tools/client-runtime/state/wrapped-notice";
import { describe, expect, it } from "vite-plus/test";

const repoRoot = NodePath.resolve(
  NodeURL.fileURLToPath(new URL(".", import.meta.url)),
  "../../../..",
);
const read = (path: string): string => NodeFS.readFileSync(NodePath.join(repoRoot, path), "utf8");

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
    expect(FORK_SHOWS_WRAPPED).toBe(false);
    expect(read(path)).toMatch(/(?:if \(|\{|\.\.\.\()FORK_SHOWS_WRAPPED/u);
  });

  it("knows every place that opens Wrapped, so a new one must be gated and listed", () => {
    const openers = ["apps/web/src", "apps/mobile/src", "apps/mobile/fork", "apps/mobile-nitro/src"]
      .flatMap((root) =>
        NodeFS.readdirSync(NodePath.join(repoRoot, root), { recursive: true, encoding: "utf8" })
          .filter((path) => /(?<!\.test|\.gen)\.tsx?$/u.test(path))
          .map((path) => `${root}/${path.replaceAll("\\", "/")}`),
      )
      .flatMap((path) => {
        const calls = read(path).match(/\bto: "\/wrapped"|\bto="\/wrapped"|\(.*"Wrapped"\)/gu);
        return calls === null ? [] : [`${path} ${calls.length}`];
      });
    expect(openers.sort()).toEqual([
      "apps/mobile-nitro/src/features/keyboard/CommandPalette.tsx 1",
      // Runs the /wrapped command, which the same file gates.
      "apps/mobile-nitro/src/features/thread/ComposerCommandMenu.tsx 1",
      "apps/mobile-nitro/src/features/usage/UsageScreen.tsx 1",
      "apps/mobile/src/features/keyboard/CommandPalette.tsx 1",
      "apps/mobile/src/features/threads/ThreadComposer.tsx 1",
      "apps/mobile/src/features/usage/UsageRouteScreen.tsx 1",
      "apps/web/src/components/CommandPalette.tsx 1",
      // Runs the /wrapped command, which useComposerMenuItems gates.
      "apps/web/src/components/chat/ChatComposer.tsx 1",
      "apps/web/src/components/sidebar/SidebarChrome.tsx 1",
    ]);
  });
});
