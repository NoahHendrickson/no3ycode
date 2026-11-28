import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { backgroundWorkActivity } from "./backgroundWorkActivity.logic";

const task = (
  kind: OrchestrationV2PendingBackgroundTask["kind"],
  description?: string,
): OrchestrationV2PendingBackgroundTask =>
  ({
    taskId: `${kind}:${description ?? ""}`,
    kind,
    ...(description === undefined ? {} : { description }),
  }) as OrchestrationV2PendingBackgroundTask;

describe("backgroundWorkActivity", () => {
  it.each([
    // A raw command with env assignments and a scratch path.
    [
      task(
        "command",
        "S=/private/tmp/claude-501/-Users-me-worktrees-app-t3-18361bc5/scratchpad && openssl rand -hex 24 > $S/devtoken && T3CODE_DEV_AUTH_TOKEN=$(cat $S/devtoken) vp run dev --no-seed",
      ),
      "Running dev server",
    ],
    // Commands read by program and subcommand.
    [
      task("command", "bash ~/.claude/skills/neon-review/run.sh --base abc123"),
      "Running neon review",
    ],
    [task("command", "gh run watch 123456 --exit-status"), "Waiting on CI"],
    [task("command", "gh pr checks 571 --watch"), "Waiting on CI"],
    [
      task("command", "cd apps/web && vp test run src/custom/x.test.ts 2>&1 | tail -40"),
      "Running tests",
    ],
    [task("command", "pnpm exec vitest run"), "Running tests"],
    [task("command", "vp run check:changed"), "Running checks"],
    [task("command", "cd apps/web && vp run typecheck"), "Running checks"],
    [task("command", "xcodebuild -scheme no3y build"), "Building"],
    [task("command", "vp run mobile:install ios"), "Building"],
    [task("command", "vp add effect"), "Installing packages"],
    [task("command", "pnpm --filter web dev"), "Running dev server"],
    [task("command", "pnpm -C apps/web test"), "Running tests"],
    [task("command", "vp run build && vp run dev"), "Running dev server"],
    [task("command", "vite build"), "Building"],
    [task("command", "vite preview"), "Running a command"],
    [task("command", "cd apps/web && sleep 60"), "Waiting"],
    // Paths, quoted text and other programs' arguments never name the work.
    [task("command", "git commit -m 'fix typecheck'"), "Running a command"],
    [task("command", "rg -n lint src"), "Running a command"],
    [task("command", "echo running the tests later"), "Running a command"],
    [task("command", "cd ~/worktrees/fix-build-tests-lint && ls"), "Running a command"],
    [task("command", "cat node_modules/vite-plus/package.json"), "Running a command"],
    [task("monitor", "tail -f /tmp/log | grep ERROR"), "Running a monitor"],
    // Descriptions, read by their opening words.
    [task("subagent", "Neon review: sprint start page"), "Running neon review"],
    [task("subagent", "Sol loop round 2"), "Running sol review"],
    [task("command", "Watch CI on the PR"), "Waiting on CI"],
    [task("command", "Start dev server in background"), "Running dev server"],
    [task("command", "Start the relay tunnel"), "Start the relay tunnel"],
    [task("subagent", "Subagent: Explore sidebar code"), "Explore sidebar code"],
    [task("subagent", "Fix the vite config"), "Fix the vite config"],
    [task("subagent", "Port the neon review skill"), "Port the neon review skill"],
    // An untitled subagent carries its prompt; only the first line is read.
    [
      task(
        "subagent",
        "Look over the sidebar diff.\nRun the tests and start the dev server; neon review comes later.",
      ),
      "Look over the sidebar diff",
    ],
    [
      task("subagent", "Investigate why the sidebar flickers whenever a thread settles"),
      "Waiting on a subagent",
    ],
    [task("background_task"), "Waiting on a background task"],
  ])("reads %j as %j", (input, expected) => {
    expect(backgroundWorkActivity([input])).toBe(expected);
  });

  it("leads with what the thread waits on and counts the other things going on", () => {
    expect(backgroundWorkActivity([])).toBeNull();
    // A dev server left up ranks under a review; the same work twice counts once.
    expect(
      backgroundWorkActivity([
        task("command", "vp run dev"),
        task("subagent", "Neon review round 1"),
        task("command", "vp test run a.test.ts"),
        task("command", "vp test run b.test.ts"),
      ]),
    ).toBe("Running neon review +2");
    // A description outranks a dev server left up.
    expect(
      backgroundWorkActivity([
        task("command", "vp run dev"),
        task("subagent", "Subagent: Explore sidebar code"),
      ]),
    ).toBe("Explore sidebar code +1");
    // Unless the agent said it waits on that server.
    expect(
      backgroundWorkActivity([
        { ...task("command", "vp run dev"), awaited: true },
        task("subagent", "Subagent: Explore sidebar code"),
      ]),
    ).toBe("Running dev server +1");
    // Tasks known only by their kind read as the composer's banner counts them, waiting included.
    expect(backgroundWorkActivity([task("command", "ls"), task("command", "pwd")])).toBe(
      "Running 2 commands",
    );
    expect(backgroundWorkActivity([task("command", "ls"), task("subagent")])).toBe(
      "Waiting on 1 subagent and 1 command",
    );
  });
});
