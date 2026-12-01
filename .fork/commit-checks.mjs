// The fork lints a commit runs (vite.config.ts `staged`) and check:changed runs before a push.
// Both are whole-repo checks: lint-owned ratchets warning counts across every fork-owned file,
// and design lint's B6 follows a story into the components it imports. So the changed paths only
// decide whether each one runs, never what it reads.
import * as NodePath from "node:path";

const REPO_ROOT = NodePath.resolve(import.meta.dirname, "..");

/** What can move lint-owned's verdict: code, the fork manifest, or the lockfile's oxlint version. */
export const ownedLintReads = (path) =>
  /\.(?:ts|tsx|mts|cts|mjs)$/u.test(path) ||
  path === ".fork/customizations.yaml" ||
  path === "pnpm-lock.yaml";

/** Design lint reads web and desktop source, stories, .fork, and Tailwind's tokens (lockfile). */
export const designLintReads = (path) =>
  /^(?:apps\/web\/src|apps\/desktop\/src|apps\/fork-storybook\/stories|\.fork)\//u.test(path) ||
  path === "apps/web/index.html" ||
  path === "pnpm-lock.yaml" ||
  path === "apps/web/package.json";

/** lint-staged task: it hands a function the staged files as absolute paths. */
export const forkStagedLints = (files) => {
  const paths = files.map((file) =>
    NodePath.relative(REPO_ROOT, file).split(NodePath.sep).join("/"),
  );
  return [
    ...(paths.some(ownedLintReads) ? ["node .fork/lint-owned.mjs --quiet"] : []),
    ...(paths.some(designLintReads) ? ["node .fork/design-lint.mjs --check"] : []),
  ];
};
