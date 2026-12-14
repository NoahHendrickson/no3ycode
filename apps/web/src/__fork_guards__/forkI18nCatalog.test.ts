// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
// Fork guard: `.fork/customizations.yaml#fork-i18n-catalog`. The catalogs are regenerated from the
// fork's source, so the check is upstream's `gt generate --check` with no fork tolerance.

import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const repoRoot = NodePath.resolve(
  NodeURL.fileURLToPath(new URL(".", import.meta.url)),
  "../../../..",
);
const check = NodeFS.readFileSync(NodePath.join(repoRoot, "scripts/i18n-check.ts"), "utf8");

describe("fork guard: fork-i18n-catalog", () => {
  it("checks every app's catalogs against the fork's own source", () => {
    expect(check).toContain('"generate", "--check"');
    expect(check).toMatch(/const APPS = \[[^\]]*"apps\/web"[^\]]*"apps\/mobile"/u);
    expect(check).not.toContain("forkRemovedKeys");
  });
});
