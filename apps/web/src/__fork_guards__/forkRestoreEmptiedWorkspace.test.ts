// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/** Fork guard — see `.fork/customizations.yaml#fork-restore-emptied-workspace`. */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { expect, it } from "vite-plus/test";

const driver = NodeFS.readFileSync(
  NodeURL.fileURLToPath(new URL("../../../server/src/vcs/GitVcsDriver.ts", import.meta.url)),
  "utf8",
);

// The driver's own test fails without this only on a case-insensitive disk, so Linux CI can't.
it("recreates an emptied workspace before the missing-files pass", () => {
  expect(driver).toMatch(
    /if \(ignoreCase\) \{(?:\s*\/\/[^\n]*)*\s*yield\* recreateWorkspace;(?:\s*\/\/[^\n]*)*\s*const missing =/,
  );
});
