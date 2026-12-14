// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/** Fork guard — see `.fork/customizations.yaml#no3y-subagent-link-chip`. */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { forkProviderMark } from "@t3tools/client-runtime/state/provider-instance-display";
import * as web from "../custom/forkSubagentLinkLogic";

function readRepoFile(relativePath: string): string {
  return NodeFS.readFileSync(
    NodeURL.fileURLToPath(new URL(`../../../../${relativePath}`, import.meta.url)),
    "utf8",
  );
}

const HREF = "t3-thread://v2/env/thread:delegated-task:a%3Ab";
type Shell = Parameters<typeof web.forkSubagentLinkKind>[0];
const base: Shell = {
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  pendingSubagentRequest: null,
  runtime: null,
  blockedOnThreadWait: false,
  latestRun: null,
};
const runtime = (status: string) => ({ status }) as NonNullable<Shell["runtime"]>;
const run = (status: string) => ({ status }) as NonNullable<Shell["latestRun"]>;

// Mobile keeps its own copy of the logic; both must answer every case the same way. Loaded by
// path because the web project does not typecheck mobile sources.
const mobile = (await import(
  /* @vite-ignore */ NodeURL.fileURLToPath(
    new URL("../../../mobile/fork/no3ySubagentLinkChip.ts", import.meta.url),
  )
)) as {
  readonly no3ySubagentChipKind: typeof web.forkSubagentLinkKind;
  readonly no3ySubagentChipLabel: typeof web.forkSubagentLinkLabel;
  readonly dropPeriodAfterSubagentChips: typeof web.dropPeriodAfterSubagentLinks;
  readonly no3ySubagentChipHrefs: typeof web.forkSubagentLinkHrefs;
};
const implementations = [
  {
    name: "web",
    kind: web.forkSubagentLinkKind,
    label: web.forkSubagentLinkLabel,
    drop: web.dropPeriodAfterSubagentLinks,
    hrefs: web.forkSubagentLinkHrefs,
  },
  {
    name: "mobile",
    kind: mobile.no3ySubagentChipKind,
    label: mobile.no3ySubagentChipLabel,
    drop: mobile.dropPeriodAfterSubagentChips,
    hrefs: mobile.no3ySubagentChipHrefs,
  },
];

describe.each(implementations)("fork guard: no3y-subagent-link-chip ($name)", (impl) => {
  it("reads a child's status the way the sidebar does", () => {
    expect(impl.kind({ ...base, hasPendingApprovals: true })).toBe("approval");
    expect(impl.kind({ ...base, hasPendingUserInput: true })).toBe("input");
    // Its own child is blocked on the user.
    const running = { ...base, runtime: runtime("running") };
    expect(impl.kind({ ...running, pendingSubagentRequest: "approval" })).toBe("approval");
    expect(impl.kind({ ...running, pendingSubagentRequest: "user_input" })).toBe("input");
    expect(impl.kind({ ...base, runtime: runtime("running") })).toBe("working");
    expect(impl.kind({ ...base, runtime: runtime("running"), blockedOnThreadWait: true })).toBe(
      "waiting",
    );
    // Parked at idle on its own background work.
    expect(impl.kind({ ...base, runtime: runtime("idle"), latestRun: run("completed") })).toBe(
      "waiting",
    );
    expect(impl.kind({ ...base, runtime: runtime("completed"), latestRun: run("completed") })).toBe(
      "done",
    );
    expect(impl.kind({ ...base, runtime: runtime("failed"), latestRun: run("failed") })).toBe(
      "failed",
    );
    expect(impl.kind({ ...base, latestRun: run("interrupted") })).toBeNull();
  });

  it("shortens a titled task to its head", () => {
    expect(impl.label("Sol review r2: composer status chips")).toBe("Sol review r2");
    expect(impl.label("a: b")).toBe("a: b");
    expect(impl.label("Explore the router")).toBe("Explore the router");
  });

  it("drops only the period that closes the chip's line", () => {
    expect(impl.drop(`Round 2 is running: [r2](${HREF}).\n\nNext.`, [HREF])).toBe(
      `Round 2 is running: [r2](${HREF})\n\nNext.`,
    );
    expect(impl.drop(`See [r2](<${HREF}>).`, [HREF])).toBe(`See [r2](<${HREF}>)`);
    expect(impl.drop(`[r2](${HREF}). Then more.`, [HREF])).toBe(`[r2](${HREF}). Then more.`);
    expect(impl.drop(`[x](${HREF}2).`, [HREF])).toBe(`[x](${HREF}2).`);
  });

  it("leaves code alone", () => {
    const fenced = `\`\`\`md\n[x](${HREF}).\n\`\`\`\nAfter [r2](${HREF}).`;
    expect(impl.drop(fenced, [HREF])).toBe(fenced.slice(0, -1));
    const inline = `Write \`[x](${HREF}).\``;
    expect(impl.drop(inline, [HREF])).toBe(inline);
    expect(impl.hrefs(`\`[x](${HREF})\``)).toEqual([]);
    expect(impl.hrefs(`[a](${HREF}) and [b](${HREF})`)).toEqual([HREF]);
  });

  it("keeps the period at the end of text still streaming in", () => {
    expect(impl.drop(`running: [r2](${HREF}).`, [HREF], true)).toBe(`running: [r2](${HREF}).`);
    expect(impl.drop(`running: [r2](${HREF}).\n\nMore`, [HREF], true)).toBe(
      `running: [r2](${HREF})\n\nMore`,
    );
  });
});

describe("fork guard: no3y-subagent-link-chip wiring", () => {
  it("renders the capsule for assistant messages on web", () => {
    expect(readRepoFile("apps/web/src/components/chat/MarkdownThreadLink.tsx")).toContain(
      "<ForkSubagentLinkChip",
    );
    const chatMarkdown = readRepoFile("apps/web/src/components/ChatMarkdown.tsx");
    expect(chatMarkdown).toContain("useForkSubagentLinkText(");
    // Assistant rows opt in; tool output, PR bodies and file previews keep upstream's chip.
    const assistantRows = readRepoFile("apps/web/src/components/chat/TimelineAssistantRows.tsx");
    expect(assistantRows.split("<ForkSubagentLinkScope value=").length - 1).toBe(2);
  });

  it("draws the model picker's provider marks in the capsule", () => {
    const chip = readRepoFile("apps/web/src/custom/ForkSubagentLinkChip.tsx");
    expect(chip).toContain("<SubagentLinkProviderIcon");
    expect(forkProviderMark("claudeAgent")).toBe("mascot");
    expect(forkProviderMark("codex")).toBe("cloud");
    expect(readRepoFile("apps/web/src/custom/icons/providerMarks.tsx")).toMatch(
      /mascot: ClaudeCodeMark,\s*cloud: CodexMark/u,
    );
    for (const other of ["codex-work", "openai", "acpRegistry", null]) {
      expect(forkProviderMark(other)).toBeNull();
    }
    const mobileChip = readRepoFile("apps/mobile/src/lib/contextChipIconSource.ts");
    expect(mobileChip).toMatch(
      /no3yProviderImage\(model.driver\)[\s\S]*?return mark;[\s\S]*?PROVIDER_CHIP_ICONS\[model.driver\]/u,
    );
    const images = readRepoFile("apps/mobile/fork/no3yProviderImage.ts");
    expect(images).toContain("forkProviderMark(driver)");
    expect(images).toMatch(/mascot: \{[^}]*provider-mascot.png[^}]*tintsIcon: false/u);
    expect(images).toMatch(/cloud: \{[^}]*provider-cloud.png[^}]*tintsIcon: false/u);
    expect(chip).toMatch(
      /<ForkProviderMarkOr\s+driver=\{props\.driver\}[\s\S]*?fallback=\{\s*<ProviderInstanceIcon/u,
    );
  });

  it("renders the capsule for assistant messages on mobile", () => {
    const threadFeed = readRepoFile("apps/mobile/src/features/threads/ThreadFeed.tsx");
    expect(threadFeed).toContain("subagentChips.customization(href) ??");
    // Replies, sent messages and reasoning all name the thread whose family holds idle children.
    expect(threadFeed.split("no3ySubagentThreadId={props.threadId}").length - 1).toBe(3);
    expect(readRepoFile("apps/mobile/src/native/useEnrichedLinkVariants.ts")).toContain(
      "if (link.capsule) {",
    );
  });

  it("underlines an ordinary thread's link in a reply on mobile", () => {
    expect(readRepoFile("apps/mobile/src/features/threads/ThreadFeed.tsx")).toMatch(
      /subagentChips\.customization\(href\) \?\?\s*no3yThreadLinkCustomization\(/u,
    );
    expect(readRepoFile("apps/mobile/src/native/useEnrichedLinkVariants.ts")).toContain(
      "underline: link.underline === true,",
    );
  });
});
