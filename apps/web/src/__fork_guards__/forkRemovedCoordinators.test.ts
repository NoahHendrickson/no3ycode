// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-removed-coordinators`. A sync that takes
 * upstream's side of either file drops what old coordinators left behind.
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

describe("fork-removed-coordinators", () => {
  it("opens a linked thread on a connected machine without pairing again", () => {
    expect(read("apps/web/src/state/linkedThreadView.ts")).toContain(
      'readEnvironment(surface.environmentId)?.connection.phase === "connected"',
    );
  });

  it("ends an iPhone's preparing state on an old coordinator's rules message", () => {
    expect(read("apps/mobile/src/state/pending-thread-creation.ts")).toContain(
      "${input.creationMessageId}:coordinator-rules",
    );
  });
});
