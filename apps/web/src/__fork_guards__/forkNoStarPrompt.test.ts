// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#fork-no-star-prompt`.
 *
 * Upstream's star prompt is triggered only by `recordPromptSent` after a send.
 * A merge that restores the call would start asking no3y users to star upstream.
 */

import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const webSrc = NodePath.resolve(NodeURL.fileURLToPath(new URL(".", import.meta.url)), "..");

function sourceFiles(dir: string): string[] {
  return NodeFS.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = NodePath.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__fork_guards__" ? [] : sourceFiles(path);
    return /\.tsx?$/u.test(entry.name) && !/\.test\.tsx?$/u.test(entry.name) ? [path] : [];
  });
}

describe("fork guard: fork-no-star-prompt", () => {
  it("never calls recordPromptSent outside its own module", () => {
    const callers = sourceFiles(webSrc)
      .filter((file) => !file.endsWith("GitHubStarPrompt.tsx"))
      .filter((file) => /\brecordPromptSent\s*\(/u.test(NodeFS.readFileSync(file, "utf8")))
      .map((file) => NodePath.relative(webSrc, file));
    expect(callers).toEqual([]);
  });

  it("keeps the fence where upstream records sends", () => {
    const send = NodeFS.readFileSync(
      NodePath.join(webSrc, "components/chat/useComposerSend.ts"),
      "utf8",
    );
    expect(send).toContain("fork:begin fork-no-star-prompt");
  });
});
