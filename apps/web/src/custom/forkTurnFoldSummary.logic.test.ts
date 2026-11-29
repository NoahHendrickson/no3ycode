/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
import { describe, expect, it } from "vite-plus/test";

import type { WorkLogEntry } from "~/session-logic";
import { forkTurnFoldSummary } from "./forkTurnFoldSummary.logic";
import { m } from "~/i18n/messages";

let id = 0;
const entry = (fields: Partial<WorkLogEntry>): WorkLogEntry => ({
  id: `work-${id++}`,
  createdAt: "2026-11-29T00:00:00Z",
  label: "Tool",
  tone: "tool",
  ...fields,
});
const thought = (detail: string) =>
  entry({ itemType: "reasoning", tone: "thinking", label: "Thinking", detail });
const command = (input: string) =>
  entry({ itemType: "command_execution", label: "Ran command", command: input, rawCommand: input });
const edit = (...files: string[]) =>
  entry({ itemType: "file_change", label: "Changed file", changedFiles: files });
const t3Tool = (toolName: string, input: unknown) =>
  entry({
    itemType: "dynamic_tool",
    label: toolName,
    toolLifecycleStatus: "completed",
    structuredPayload: { type: "dynamic_tool", toolName, input } as never,
  });

const summary = (...entries: WorkLogEntry[]) => forkTurnFoldSummary(entries, m);

describe("forkTurnFoldSummary", () => {
  it("leads with the last thought's heading", () => {
    expect(
      summary(
        thought("**Reading source files**\n\nLooking at the timeline."),
        edit("a.ts"),
        thought("**Checking callback cancellation races**"),
      ),
    ).toBe("Checking callback cancellation races");
  });

  it("reads plain-prose thoughts (Claude, Gemini) as the turn's actions", () => {
    expect(
      summary(
        thought("I'm checking whether the label should lose its quote marks."),
        edit("a.ts", "b.ts"),
        command("cd apps/web && vp test run src/custom"),
        command("git status"),
      ),
    ).toBe("Changed 2 files, ran tests");
  });

  it("names known commands and never shows one as written", () => {
    expect(summary(command("vp i"), command("vp run typecheck"))).toBe(
      "Installed packages, ran checks",
    );
    const counted = summary(command("grep -rn 'secret' apps/web/src"), command("cat a.ts"));
    expect(counted).toBe("Ran 2 commands");
  });

  it("names T3 tools the way the work log does", () => {
    expect(
      summary(
        t3Tool("mcp__t3-code__link_pull_request", {
          url: "https://github.com/acme/app/pull/1",
        }),
      ),
    ).toBe("Linked 1 pull request");
  });

  it("falls back when the turn only thought, its tools did nothing, or its work was not sent", () => {
    expect(summary(thought("I'm going to answer yes, briefly."))).toBeNull();
    expect(summary(entry({ label: "Mystery tool" }))).toBeNull();
    // A declined or failed tool did nothing.
    expect(summary({ ...edit("a.ts"), toolLifecycleStatus: "declined" })).toBeNull();
    const deferred = edit("a.ts");
    expect(
      summary({
        ...deferred,
        projectedItem: {
          item: { deferredWork: { cursor: "c", itemCount: 151, lastOrdinal: 151 } },
        } as never,
      }),
    ).toBeNull();
  });
});
