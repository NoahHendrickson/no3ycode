import { describe, expect, it } from "vite-plus/test";

import { threadActivitySummary } from "./threadActivity.logic";

type Kind = "subagent" | "command" | "monitor" | "background_task";
const task = (kind: Kind, description?: string) =>
  description === undefined ? { kind } : { kind, description };

describe("threadActivitySummary", () => {
  it.each([
    // The owner's report: a background dev server whose description was the raw command.
    [
      task(
        "command",
        "S=/private/tmp/claude-501/-Users-me-worktrees-app-t3-18361bc5/scratchpad && openssl rand -hex 24 > $S/devtoken && T3CODE_DEV_AUTH_TOKEN=$(cat $S/devtoken) vp run dev --no-seed",
      ),
      "Running dev server",
    ],
    [task("subagent", "Neon review: sprint start page"), "Running neon review"],
    [
      task("command", "bash ~/.claude/skills/neon-review/run.sh --base abc123"),
      "Running neon review",
    ],
    [task("subagent", "Sol loop round 2"), "Running sol review"],
    [task("command", "gh run watch 123456 --exit-status"), "Waiting on CI"],
    [task("command", "Watch CI on the PR"), "Waiting on CI"],
    [task("command", "cd apps/web && vp test run src/custom/x.test.ts 2>&1"), "Running tests"],
    [task("command", "vp run check:changed"), "Running checks"],
    [task("command", "cd apps/web && vp run typecheck"), "Running checks"],
    [task("command", "xcodebuild -scheme no3y build"), "Building"],
    [task("command", "node shot.mjs after dark # playwright capture"), "Taking screenshots"],
    [task("command", "vp i"), "Installing packages"],
    [task("command", "vp add effect"), "Installing packages"],
    // Words in a path never name the work.
    [task("command", "cd ~/worktrees/fix-build-tests-lint && vp run dev"), "Running dev server"],
    [task("command", "oxlint tests/foo.ts"), "Running checks"],
    [task("command", "cat node_modules/vite-plus/package.json"), "Running a command"],
    [task("command", "sleep 300 && gh pr view 12"), "Waiting"],
    // A description written for people stays, when it is short.
    [task("command", "Start the relay tunnel"), "Start the relay tunnel"],
    [task("subagent", "Subagent: Explore sidebar code"), "Explore sidebar code"],
    // Anything else falls back to its kind, never the raw text.
    [task("command", "FOO=1 ./scripts/do-thing.sh /tmp/out"), "Running a command"],
    [task("command", "git fetch origin"), "Running a command"],
    [
      task("subagent", "Investigate why the sidebar flickers whenever a thread settles"),
      "Running a subagent",
    ],
    [task("monitor", "tail -f /tmp/log | grep ERROR"), "Monitoring"],
    [task("background_task"), "Working in the background"],
  ])("reads %j as %j", (input, expected) => {
    expect(threadActivitySummary([input])).toBe(expected);
  });

  it("leads with what the thread waits on and counts the other things going on", () => {
    expect(threadActivitySummary([])).toBeNull();
    // A dev server left up ranks under a review; the same work twice counts once.
    expect(
      threadActivitySummary([
        task("command", "vp run dev"),
        task("subagent", "Neon review round 1"),
        task("command", "vp test run a.test.ts"),
        task("command", "vp test run b.test.ts"),
      ]),
    ).toBe("Running neon review +2");
    // A description outranks a dev server left up.
    expect(
      threadActivitySummary([
        task("command", "vp run dev"),
        task("subagent", "Subagent: Explore sidebar code"),
      ]),
    ).toBe("Explore sidebar code +1");
    expect(threadActivitySummary([task("command", "a"), task("command", "b")])).toBe(
      "Running 2 commands",
    );
    expect(threadActivitySummary([task("command", "a"), task("subagent")])).toBe("Running 2 tasks");
  });
});
