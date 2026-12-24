// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/** Fork guard — see `.fork/customizations.yaml#fork-commit-checks`. */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { forkStagedLints } from "../../../../.fork/commit-checks.mjs";

const repoRoot = NodePath.resolve(import.meta.dirname, "../../../..");
const read = (file: string) => NodeFS.readFileSync(NodePath.join(repoRoot, file), "utf8");
const staged = (...files: Array<string>) =>
  forkStagedLints(files.map((file) => NodePath.join(repoRoot, file)));

describe("fork guard: lint at commit and push", () => {
  it("runs the fork lints a staged change can fail", () => {
    expect(staged("apps/web/src/custom/SidebarV2ListSection.tsx")).toEqual([
      "node .fork/lint-owned.mjs --quiet",
      "node .fork/design-lint.mjs --check",
    ]);
    expect(staged("apps/web/src/custom/ComposerShell.css")).toEqual([
      "node .fork/design-lint.mjs --check",
    ]);
    expect(staged("apps/server/src/index.ts")).toEqual(["node .fork/lint-owned.mjs --quiet"]);
    expect(staged("docs/user/README.md")).toEqual([]);
  });

  it("runs them after fmt and lint in the commit hook", () => {
    expect(read("vite.config.ts")).toMatch(
      /"\*": \[\s*"vp fmt[^"]*",\s*"node scripts\/lint-staged\.ts",\s*\/\*[^*]*\*\/\s*\/\/[^\n]*\s*forkStagedLints,/u,
    );
  });

  it("checks pushes with check:changed", () => {
    expect(read(".vite-hooks/pre-push")).toContain("exec vp run check:changed");
  });

  it("runs the tracked hooks in every worktree", () => {
    for (const hook of ["pre-commit", "pre-push"]) {
      const file = NodePath.join(repoRoot, ".vite-hooks", hook);
      expect(NodeFS.statSync(file).mode & 0o111, hook).not.toBe(0);
      expect(read(`.vite-hooks/${hook}`), hook).toMatch(/^#!\/usr\/bin\/env sh\n/u);
      expect(read(`.vite-hooks/${hook}`), hook).toContain(". .fork/hook-deps.sh");
    }
    expect(read("scripts/setup-worktree.ts")).toContain(
      'gitConfig("core.hooksPath", ".vite-hooks")',
    );
  });

  it("stops a hook with a fix when the worktree has no dependencies", () => {
    const worktree = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "fork-hook-deps-"));
    try {
      NodeFS.mkdirSync(NodePath.join(worktree, ".fork"));
      NodeFS.copyFileSync(
        NodePath.join(repoRoot, ".fork/hook-deps.sh"),
        NodePath.join(worktree, ".fork/hook-deps.sh"),
      );
      const run = () =>
        NodeChildProcess.spawnSync("sh", ["-c", ". .fork/hook-deps.sh && echo ran"], {
          cwd: worktree,
          encoding: "utf8",
        });
      const missing = run();
      expect(missing.status).toBe(1);
      expect(missing.stderr).toContain("Run `vp i`");
      NodeFS.mkdirSync(NodePath.join(worktree, "node_modules/vite-plus"), { recursive: true });
      expect(run().stdout).toBe("ran\n");
    } finally {
      NodeFS.rmSync(worktree, { recursive: true, force: true });
    }
  });
});
