import { describe, expect, it } from "vite-plus/test";

import {
  forkThreadLaunchFromToolItem,
  threadLaunchActivityLine,
  threadMergeRequestText,
} from "./forkThreadLaunches.ts";

describe("forkThreadLaunchFromToolItem", () => {
  const input = { title: "Optimize images", message: "Swap the hero to next/image" };
  it.each([
    {
      name: "a finished Claude call",
      item: {
        toolName: "mcp__t3-code__t3_thread_launch",
        input,
        output: { threadId: "thread-1" },
        status: "completed" as const,
      },
      launch: {
        title: "Optimize images",
        threadId: "thread-1",
        environmentId: null,
        callStatus: "started",
      },
    },
    {
      name: "a Codex call to another machine, still running",
      item: {
        toolName: "t3-code.t3_thread_launch",
        input: { ...input, environmentId: "env-2" },
        status: "running" as const,
      },
      launch: {
        title: "Optimize images",
        threadId: null,
        environmentId: "env-2",
        callStatus: "starting",
      },
    },
    {
      name: "a call that failed",
      item: {
        toolName: "mcp__t3-code__t3_thread_launch",
        input,
        output: { isError: true },
        status: "completed" as const,
      },
      launch: {
        title: "Optimize images",
        threadId: null,
        environmentId: null,
        callStatus: "failed",
      },
    },
    {
      name: "an input cut down on the wire",
      item: {
        toolName: "mcp__t3-code__t3_thread_launch",
        input: { summary: "…", truncated: true },
        output: { threadId: "thread-1" },
        status: "completed" as const,
      },
      launch: { title: null, threadId: "thread-1", environmentId: null, callStatus: "started" },
    },
  ])("reads $name", ({ item, launch }) => {
    expect(forkThreadLaunchFromToolItem(item)).toEqual(launch);
  });

  it("ignores other tools", () => {
    expect(
      forkThreadLaunchFromToolItem({
        toolName: "mcp__t3-code__t3_thread_send",
        input,
        status: "completed",
      }),
    ).toBeUndefined();
  });
});

describe("threadLaunchActivityLine", () => {
  it.each([
    ["Reading the nav and footer components", "Reading the nav and footer components"],
    ["\n\n## Plan\nStep one", "Plan"],
    ["**`CustomerLogos.tsx`** is done", "CustomerLogos.tsx is done"],
    ["- See [the PR](https://example.com/1)", "See the PR"],
    ["```ts\nconst a = 1;", "const a = 1;"],
    ["   ", null],
    [null, null],
  ])("reads %j as %j", (text, line) => {
    expect(threadLaunchActivityLine(text)).toBe(line);
  });
});

describe("threadMergeRequestText", () => {
  it("asks the owning thread to check once more, then merge the PR it names by its method", () => {
    const url = "https://github.com/NoahHendrickson/no3ycode/pull/572";
    const text = threadMergeRequestText({ number: 572, url }, "squash");
    expect(text.startsWith(`Merge PR #572 (${url}). The owner approved it.`)).toBe(true);
    expect(text).toContain("Do one last check first");
    expect(text).toContain("merge it (merge method: squash)");
    expect(text).toContain("report back instead of merging");
  });
});
