// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-no3y-tool-leaf`.
 *
 * no3y's own tool rows draw the brand leaf, not the no3y mark. A sync that takes upstream's call
 * sites compiles clean and silently brings the mark back.
 */

import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const repoRoot = NodePath.resolve(
  NodeURL.fileURLToPath(new URL(".", import.meta.url)),
  "../../../..",
);
const read = (relativePath: string): string =>
  NodeFS.readFileSync(NodePath.join(repoRoot, relativePath), "utf8");

describe("fork guard: fork-no3y-tool-leaf", () => {
  it("draws the shared leaf on every no3y tool row", () => {
    for (const file of [
      "apps/web/src/components/chat/TimelineToolActivityIcon.tsx",
      "apps/web/src/components/chat/V2LifecycleRow.tsx",
    ]) {
      const source = read(file);
      expect(source).toMatch(/<HugeGlyph\s+data=\{NO3Y_TOOL_LEAF\}/u);
      expect(source).not.toContain("<T3Wordmark");
    }
    const mobile = read("apps/mobile/src/features/threads/thread-work-log.tsx");
    expect(mobile).toContain("icon={NO3Y_TOOL_LEAF_WORK_ICON}");
    expect(mobile).not.toContain("<T3Wordmark");
    expect(read("apps/mobile/fork/no3yWorkIcons.tsx")).toContain(
      "NO3Y_TOOL_LEAF_WORK_ICON = stroke(NO3Y_TOOL_LEAF)",
    );
  });
});
