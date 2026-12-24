// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/README.md` §4b and `.fork/customizations.yaml#fork-sprints`.
 * A sprint is a bot tagged `sprint`: bot machinery, its own Sidebar section, no mascot, never
 * self-scheduled, owner messages steer. Each turn is told its library's file names; threads own
 * their PRs short of merging and save outputs to the library.
 */

import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { FORK_BOT_THREAD_TAG, FORK_BOT_WORK_TAG_PREFIX } from "@t3tools/shared/forkBotTags";
import {
  parseSprintThreadModels,
  withSprintThreadModel,
} from "@t3tools/client-runtime/fork-sprint-threads";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import * as Schema from "effect/Schema";
import { ForkCreateSprintInput } from "@t3tools/contracts/rpc";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { assert, describe, expect, it, vi } from "vite-plus/test";

import { moveSidebarSprint } from "../custom/sprints/sidebarSprintOrder";
import { filterSidebarV2VisibleThreads } from "../custom/forkSidebarVisibleThreads";
import { isListedSprint } from "../custom/bots/botThreads";
import { botThreadsPanelBotId } from "../custom/bots/botWork";
import { SPRINT_CONTEXT_DIRECTORY } from "@t3tools/client-runtime/fork-sprint-files";
import {
  SPRINT_PROJECTS_FILE,
  withoutSprintProject,
  withSprintProject,
} from "../custom/sprints/sprintProjectsFile";
import {
  SPRINT_PANEL_TABS,
  sprintChildRouteState,
  sprintChildView,
} from "../custom/sprints/sprintPanelState";
import {
  SPRINT_CHANGE_PREVIEW_BYTES,
  SPRINT_FILE_PREVIEW_BYTES,
  SPRINT_HOOK_OUTPUT_LIMIT,
  SPRINT_RULES_VERSION,
  sprintRulesRefresh,
  sprintSeedFiles,
} from "../custom/sprints/sprintSeedFiles";
import {
  FORK_SPRINT_TAG,
  listSidebarSprints,
  parseSprintGoal,
  SPRINT_MEMORY_FILE,
  SPRINT_OWNER_EDITS_DIRECTORY,
  SPRINT_PLAN_FILE,
  withSprintAnswer,
} from "@t3tools/client-runtime/fork-sprint-threads";
import { sprintThreadLists } from "../custom/sprints/SidebarV2SprintList";
import {
  canDraftSprint,
  sprintDraftFiles,
  sprintConversionInput,
} from "../custom/sprints/sprintConversion";
import { makeThreadFixture } from "../test-fixtures";
import type { Thread } from "../types";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

function tagged(id: string, tags: ReadonlyArray<string>): Thread {
  const thread = makeThreadFixture({ id: id as Thread["id"] });
  return { ...thread, source: { ...thread.source, tags } };
}

const petal = tagged("petal", [FORK_BOT_THREAD_TAG]);
const sprint = tagged("sprint", [FORK_BOT_THREAD_TAG, FORK_SPRINT_TAG]);
const sprintWork = tagged("sprint-fix", [`${FORK_BOT_WORK_TAG_PREFIX}sprint`]);
// A subagent inherits `sprint` without `bot`: it is the sprint's helper, never a sprint.
const sprintSubagent = tagged("sprint-sub", [FORK_SPRINT_TAG]);

const identity = {
  name: "Composer redesign",
  threadId: "sprint",
  projectId: "project-test",
  projectTitle: "no3ycode",
  projectRoot: "/repo",
  folderPath: "/scratch/sprints/composer-redesign-sprint",
};
const otherProjects = [{ id: "project-docs", title: "Docs", root: "/docs" }];
const apiProject = { id: "project-api", title: "API", root: "/api" };
const seeded = sprintSeedFiles({
  ...identity,
  goal: "Redesign the composer for Flat Glass",
  otherProjects,
  threadModel: { instanceId: "claudeAgent", model: "claude-opus-5-5" } as never,
  today: "2026-11-27",
});
const seededFile = (path: string) =>
  seeded.find((file) => file.relativePath === path)?.contents ?? "";

/** A temp folder holding `files`, with the turn hook from its `.claude/settings.json`. */
function sprintFolder(files: ReadonlyArray<{ relativePath: string; contents: string }>) {
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "sprint-hook-"));
  const write = (relativePath: string, contents: string) => {
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(folder, relativePath)), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(folder, relativePath), contents);
  };
  for (const file of files) write(file.relativePath, file.contents);
  const run = (event: "UserPromptSubmit" | "SessionStart", env = {}) => {
    const settings = JSON.parse(
      NodeFS.readFileSync(NodePath.join(folder, ".claude/settings.json"), "utf8"),
    );
    return NodeChildProcess.execFileSync(
      "/bin/sh",
      ["-c", settings.hooks[event][0].hooks[0].command],
      {
        env: { PATH: process.env.PATH, CLAUDE_PROJECT_DIR: folder, ...env },
        encoding: "utf8",
      },
    );
  };
  return {
    folder,
    write,
    runTurnHook: () => run("UserPromptSubmit"),
    runSessionStart: () => run("SessionStart"),
    runInCompactionCopy: (event: Parameters<typeof run>[0]) =>
      run(event, { T3CODE_COMPACTION_COPY: "1" }),
  };
}

// The generated files for `seeded`'s sprint, pinned to the rules version they ship as.
const PINNED_RULES = {
  version: 24,
  sha256: "b7497d51ab02f83e043d3ca5e222ac00a5234a8dbcaa9e5073366b247f935a38",
};

const isConversionInput = Schema.is(ForkCreateSprintInput);

describe("fork guard: fork-sprints", () => {
  it("only converts idle regular threads and keeps reviewed files free of default crew rules", () => {
    const regular = tagged("regular", []).source;
    expect(canDraftSprint(regular)).toBe(true);
    // The `coordinator` tag of a removed feature: such a thread is a regular one.
    expect(canDraftSprint(tagged("old-lead", ["coordinator"]).source)).toBe(true);
    for (const blocked of [
      sprint.source,
      sprintWork.source,
      sprintSubagent.source,
      { ...regular, status: "running" as const },
      {
        ...regular,
        forkWorkOwner: { environmentId: sprint.environmentId, threadId: sprint.id, joinedAtMs: 1 },
      },
    ]) {
      expect(canDraftSprint(blocked)).toBe(false);
    }
    const files = sprintDraftFiles(
      `## Goal
Ship search
## Phases
- [x] Index
- [ ] Ranking
## Memory
- Use SQLite
## Instructions
- Always check ranking.`,
      regular.modelSelection,
    );
    assert.isNotNull(files);
    /* fork:begin fork-thread-to-sprint — see .fork/customizations.yaml#fork-thread-to-sprint */
    const input = sprintConversionInput(
      regular.id,
      { id: regular.projectId, title: apiProject.title, workspaceRoot: apiProject.root },
      "/scratch",
      "Search",
      { revision: "1", files },
    );
    expect(isConversionInput(input)).toBe(true);
    expect(input.files.find((file) => file.relativePath === "CREW.md")?.contents).toBe(
      files["CREW.md"],
    );
    /* fork:end fork-thread-to-sprint */
    expect(parseSprintGoal(files["PLAN.md"])).toBe("Ship search");
    expect(files["PLAN.md"]).toContain("- [x] Index\n- [ ] Ranking");
    expect(files["CREW.md"]).toBe("# Instructions\n\n- Always check ranking.\n");
    expect(files["MEMORY.md"]).toContain("Use SQLite");
    expect(readSibling("../custom/bots/useProjectMembership.ts")).toContain(
      'id: "turn-into-sprint"',
    );
  });
  it("round trips the ordered child pool and restores a single default", () => {
    const first = {
      instanceId: ProviderInstanceId.make("codex"),
      model: "first",
      options: [{ id: "effort", value: "high" }],
    };
    const other = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "other" };
    const single = withSprintThreadModel(seededFile("PLAN.md"), first);
    const pool = withSprintThreadModel(single, [other, first]);
    expect(pool).toContain("as `modelPool` and omit `modelSelection`");
    expect(parseSprintThreadModels(pool)).toEqual([other, first]);
    expect(withSprintThreadModel(pool, [first])).toBe(single);
    expect(seededFile("CLAUDE.md")).toContain("as `modelPool`");
  });

  it("lists active, blocked or unread direct project threads in activity order", () => {
    const running = { ...sprintWork, remoteWorking: true, updatedAt: "2026-12-03T10:00:00Z" };
    const asking = {
      ...tagged("ask", ["bot-work:sprint"]),
      hasPendingUserInput: true,
      updatedAt: "2026-12-02T10:00:00Z",
    };
    const unread = {
      ...tagged("unread", ["bot-work:sprint"]),
      latestRun: {
        runId: RunId.make("done"),
        status: "completed" as const,
        requestedAt: null,
        startedAt: null,
        completedAt: "2026-12-01T10:00:00Z",
        assistantMessageId: null,
      },
      updatedAt: "2026-12-01T10:00:00Z",
      lastVisitedAt: "2026-12-01T09:00:00Z",
    };
    const read = { ...unread, id: ThreadId.make("read"), lastVisitedAt: unread.updatedAt };
    const nested = {
      ...running,
      id: ThreadId.make("nested"),
      lineage: {
        ...sprintWork.lineage,
        relationshipToParent: "subagent" as const,
        parentThreadId: asking.id,
      },
    };
    const { lists } = sprintThreadLists(
      [sprint],
      [asking, nested, read, { ...running, archivedAt: running.updatedAt }, unread, running],
      {},
      null,
      {},
      new Map(),
      Date.parse("2026-12-04T00:00:00Z"),
    );
    expect(lists.get("environment-test:sprint")?.map((row) => row.thread)).toEqual([
      running,
      asking,
      unread,
    ]);
    const panel = sprintThreadLists(
      [sprint],
      [nested, { ...asking, hasPendingUserInput: false, settledOverride: "settled" }],
      {},
      "environment-test:sprint",
      { "environment-test:ask": "hidden" },
      new Map(),
      Date.parse("2026-12-04T00:00:00Z"),
      { environmentId: nested.environmentId, threadId: nested.id },
    );
    expect(panel.lists.get("environment-test:sprint")?.[0]?.thread.id).toBe(asking.id);
    const sidebar = readSibling("../components/Sidebar.tsx");
    expect(sidebar).toMatch(/sidebar-v2-sprint-threads:v1",\s*false/);
    expect(sidebar).toMatch(/<SidebarV2SprintList[^>]*compact=\{compactCards\}/);
    const list = readSibling("../custom/sprints/SidebarV2SprintList.tsx");
    expect(list).toContain("SIDEBAR_V2_CARD_ALIGNMENT.listGap");
    expect(list).toContain("threadCardTitleClassName(");
    // No fill behind an open project (owner, 2026-12-19): only the lead or one child is lit.
    const group = list.slice(
      list.indexOf("function SprintWithThreads("),
      list.indexOf("function SprintChildren("),
    );
    expect(group).toContain("{...itemProps}");
    expect(group).not.toMatch(/\bbg-|surface/i);
    expect(sidebar).toMatch(/threadRowSurfaceClassName\(\{[^}]*isActive: isCurrent,/);
    expect(list).toMatch(/threadRowSurfaceClassName\(\{\s*isActive: props.active,/);
    expect(sidebar).toMatch(/sidebar-v2-sprint-thread-providers:v1",\s*true/);
    expect(list).toContain("props.showProviderIcons ?");
    expect(list).toMatch(/<ForkThreadProviderMark\b[^>]*size="md"/);
    expect(list).toContain("props.renderPullRequest(thread, pr)");
    expect(sidebar).toMatch(/renderPullRequest=\{[^]*?<SidebarThreadPullRequestBadge/);
    expect(list).toContain("<ThreadMachineLabel ");
  });

  it("shows a project's arrow on hover, focus or touch, and its machine only for running threads", () => {
    const list = readSibling("../custom/sprints/SidebarV2SprintList.tsx");
    const fold = list.slice(list.indexOf("fold: ("), list.indexOf("<SidebarV2SectionCaret"));
    for (const reveal of [
      "opacity-0",
      "group-has-focus-visible/v2-row:opacity-100",
      "group-focus-visible/v2-row:opacity-100",
      "group-any-hover/v2-row:opacity-100",
      "[@media(any-hover:none)]:opacity-100",
    ]) {
      expect(fold).toContain(reveal);
    }
    // botWork.test.ts covers which machine that is.
    expect(readSibling("../components/Sidebar.tsx")).toMatch(
      /machineEnvironmentId = !isSprintThread\(thread\.source\)\s*\? thread\.environmentId\s*: props\.sprintList\?\.childrenVisible\s*\? null\s*: \(props\.botWork\?\.machine \?\? null\);/,
    );
  });

  it("keeps idle rows for ten minutes after work stops or the open thread is left", () => {
    const key = "environment-test:sprint-fix";
    const start = Date.parse("2026-12-13T10:00:00Z");
    using clock = vi.spyOn(Date, "now").mockReturnValue(start);
    let previous = new Map<string, number>();
    const step = (elapsed: number, open: boolean, thread = sprintWork) => {
      clock.mockReturnValue(start + elapsed);
      const result = sprintThreadLists(
        [sprint],
        [thread],
        {},
        open ? key : null,
        {},
        previous,
        start + elapsed,
      );
      previous = result.visibleUntil;
      return result.lists.get("environment-test:sprint")?.[0];
    };
    expect(step(0, false)).toBeUndefined();
    expect(step(0, false, { ...sprintWork, remoteWorking: true })).toBeDefined();
    expect(step(1000, false)).toBeDefined();
    expect(step(601_000, false)).toBeDefined();
    expect(step(601_001, false)).toBeUndefined();
    expect(step(700_000, true)).toBeDefined();
    expect(step(1_500_000, true)).toBeDefined();
    expect(step(1_600_000, false, { ...sprintWork, settledOverride: "settled" })).toBeUndefined();
    expect(step(1_720_000, false)).toBeDefined();
    expect(step(2_200_000, false)).toBeDefined();
    expect(step(2_200_001, false)).toBeUndefined();
  });

  it("keeps pins and an active rename through settlement or idle expiry and ignores legacy hides", () => {
    const key = "environment-test:sprint-fix";
    const completedAt = "2026-12-13T10:00:00Z";
    const now = Date.parse(completedAt);
    const idle = {
      ...sprintWork,
      latestRun: {
        runId: RunId.make("done"),
        status: "completed" as const,
        requestedAt: null,
        startedAt: null,
        completedAt,
        assistantMessageId: null,
      },
      lastVisitedAt: completedAt,
    };
    const show = (
      thread: Thread,
      choice: "pinned" | "hidden" | null,
      editing = false,
      elapsed = 0,
    ) =>
      sprintThreadLists(
        [sprint],
        [thread],
        {},
        null,
        choice ? { [key]: choice } : {},
        new Map(),
        now + elapsed,
        null,
        editing ? key : null,
      );
    expect(
      show(idle, "pinned", false, 900_000).lists.get("environment-test:sprint")?.[0],
    ).toMatchObject({ pinned: true });
    expect(show(idle, null, false, 900_000).visibleUntil.has(key)).toBe(false);
    expect(show(idle, null).visibleUntil.has(key)).toBe(true);
    expect(show(idle, "hidden").visibleUntil.has(key)).toBe(true);
    const settled = { ...idle, settledOverride: "settled" as const };
    const project = "environment-test:sprint";
    expect(show(settled, null).lists.get(project)).toHaveLength(0);
    expect(show({ ...settled, remoteWorking: true }, null).lists.get(project)).toHaveLength(1);
    expect(show({ ...settled, hasPendingUserInput: true }, null).lists.get(project)).toHaveLength(
      1,
    );
    expect(show(settled, "pinned").lists.get(project)).toHaveLength(1);
    expect(show(settled, null, true).lists.get(project)).toHaveLength(1);
    const editing = show(idle, null, true, 900_000);
    expect(editing.lists.get("environment-test:sprint")?.[0]?.thread).toBe(idle);
    expect(editing.visibleUntil.get(key)).toBe(now + 600_000);
  });

  it("lists sprints in their own section, and nothing else there", () => {
    const threads = [petal, sprint, sprintSubagent];
    expect(listSidebarSprints(threads).map((thread) => thread.id)).toEqual(["sprint"]);
    expect(isListedSprint(sprint)).toBe(true);
    expect(isListedSprint(petal)).toBe(false);
  });

  it("keeps a sprint and its work off the thread list, in its Threads panel", () => {
    const mine = makeThreadFixture({ id: "mine" as Thread["id"] });
    const threads = [mine, sprint, sprintWork];
    const visible = filterSidebarV2VisibleThreads(threads, null, new Set());
    expect(visible.map((thread) => thread.id)).toEqual(["mine"]);
    expect(listSidebarSprints(threads).map((thread) => thread.id)).toEqual(["sprint"]);
    expect(botThreadsPanelBotId(sprintWork, sprint)).toBe("sprint");
    expect(botThreadsPanelBotId(sprint, null)).toBe("sprint");
  });

  it("lists a thread still tagged `coordinator`, and what it launched, as ordinary threads", () => {
    const lead = tagged("old-lead", ["coordinator"]);
    const launched = makeThreadFixture({ id: "launched" as Thread["id"] });
    const threads = [lead, launched];
    const ids = (rows: ReadonlyArray<Thread>) => rows.map((thread) => thread.id);
    expect(ids(filterSidebarV2VisibleThreads(threads, null, new Set()))).toEqual([
      "old-lead",
      "launched",
    ]);
    expect(listSidebarSprints(threads)).toEqual([]);
    expect(botThreadsPanelBotId(lead, null)).toBeNull();
  });

  it("opens member settings from the row and both chats, and creates from the Threads tab", () => {
    expect(readSibling("../components/chat/ChatHeader.tsx")).toMatch(
      /fork:begin fork-project-thread-settings[^\n]*\n\s*\{isServerThread \? <ProjectThreadHeaderSettings threadRef=\{activeThreadRef\} \/>/u,
    );
    expect(readSibling("../custom/bots/BotThreadRowActions.tsx")).toContain(
      "<ProjectThreadSettings thread={thread} row />",
    );
    expect(readSibling("../custom/bots/BotThreadsChild.tsx")).toContain(
      "<ProjectThreadSettings thread={child} />",
    );
    const settings = readSibling("../custom/sprints/ProjectThreadSettings.tsx");
    expect(settings).toContain("<SlidersHorizontalIcon");
    expect(settings).toContain("<ProjectThreadSettings thread={thread} inChat />");
    expect(readSibling("../custom/sprints/SprintPanel.tsx")).toContain(
      "controls={<SprintThreadModel",
    );
    const actions = readSibling("../custom/sprints/SprintThreadModel.tsx");
    expect(actions).toContain("<NewProjectThread");
    expect(actions).toContain("<PlusIcon");
    expect(actions).toContain("threadEnvironment.setProjectMembership");
  });

  it("shows a member beside its project without the project's own panel", () => {
    expect(readSibling("../custom/sprints/useSprintThreadSplit.tsx")).toContain(
      "threadParentOf(thread)",
    );
    const chat = readSibling("../components/ChatView.tsx");
    expect(chat).toContain(
      "const hideSprintPanel = sprintSplit !== null && forkBotThreadsIsSprint;",
    );
    expect(chat).toContain("botThreadsThreadRef: hideSprintPanel ? null : activeThreadRef");
    expect(chat).toContain("!hideSprintPanel && forkBotThreadsBot !== null");
  });

  it("seeds a reactive sprint whose goal reads back from PLAN.md", () => {
    const rules = seededFile("CLAUDE.md");
    expect(rules).toContain("Your turns are short");
    expect(rules).toContain("You only act when asked");
    expect(rules).toContain("Do not create scheduled tasks");
    expect(rules).toContain("project-test");
    expect(parseSprintGoal(seededFile(SPRINT_PLAN_FILE))).toBe(
      "Redesign the composer for Flat Glass",
    );
    // No job, no digest: those were a Petal's.
    expect(seeded.map((file) => file.relativePath)).not.toContain("JOB.md");
    expect(seeded.map((file) => file.relativePath)).not.toContain("DIGEST.md");
  });

  it("tells the sprint about its context files on every turn", () => {
    expect(seededFile("CLAUDE.md")).toContain(`${SPRINT_CONTEXT_DIRECTORY}/\` in this folder`);
    const settings = JSON.parse(seededFile(".claude/settings.json"));
    expect(settings.hooks.UserPromptSubmit[0].hooks[0].command).toBe(
      'sh "$CLAUDE_PROJECT_DIR/.claude/hooks/turn.sh"',
    );
    expect(seededFile(".claude/hooks/turn.sh")).toContain("Now:");
    expect(readSibling("../custom/sprints/SprintPanel.tsx")).toContain("<SprintPanelTabStrip");
  });

  it("shares one instructions file and one memory with its threads, and shows it their changes once", () => {
    // CREW.md is what the server adds to each launched thread, so the sprint imports that same file.
    expect(seededFile("CLAUDE.md")).toContain("\n@CREW.md\n");
    expect(seededFile("CREW.md")).toContain(
      `/scratch/sprints/composer-redesign-sprint/${SPRINT_MEMORY_FILE}`,
    );
    expect(seeded.map((file) => file.relativePath)).toContain(SPRINT_MEMORY_FILE);

    const { folder, write, runTurnHook: run } = sprintFolder(seeded);
    try {
      write("context/spec.md", "spec");
      write(`${SPRINT_OWNER_EDITS_DIRECTORY}/CREW.md`, "");
      const first = run();
      expect(first).toContain("Library files added, newest first:\nspec.md");
      expect(first).toContain("Your owner changed CREW.md. It now reads:\n# Instructions");
      expect(first).toContain("MEMORY.md changed. It now reads:\n# Memory");
      // Shown once: the marker goes with it, and memory is shown again only when it changes.
      const second = run();
      expect(second).not.toContain("Your owner changed");
      expect(second).not.toContain("MEMORY.md changed");
      expect(second).not.toContain("Library files");
      // A file rewritten in place keeps its name, so its time says it changed, even within the
      // second the listing was taken in; it is named once.
      write("context/spec.md", "spec, revised");
      const at = (time: string) => new Date(`2020-01-01T00:00:00.${time}Z`);
      NodeFS.utimesSync(NodePath.join(folder, ".claude/library-seen"), at("100"), at("100"));
      NodeFS.utimesSync(NodePath.join(folder, "context/spec.md"), at("900"), at("900"));
      expect(run()).toContain(
        "Library files changed (read one when the work touches it):\nspec.md",
      );
      expect(run()).not.toContain("Library files");
      // A change shows only what changed.
      NodeFS.appendFileSync(NodePath.join(folder, SPRINT_MEMORY_FILE), "- 2026-11-27: Use pnpm.\n");
      const third = run();
      expect(third).toContain(
        "MEMORY.md changed.\nIts new or changed lines:\n- 2026-11-27: Use pnpm.",
      );
      expect(third).not.toContain("# Memory");
      expect(third).not.toContain("budget");
      // A reorder changes the file but no line of it, so there is nothing to show.
      const memory = NodeFS.readFileSync(NodePath.join(folder, SPRINT_MEMORY_FILE), "utf8");
      NodeFS.writeFileSync(
        NodePath.join(folder, SPRINT_MEMORY_FILE),
        memory.split("\n").toReversed().join("\n"),
      );
      expect(run()).not.toContain("MEMORY.md changed");
    } finally {
      NodeFS.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("shows what changed in a long CREW.md, library files in subfolders, and @paths in imports", () => {
    const { folder, write, runTurnHook: run, runSessionStart } = sprintFolder(seeded);
    try {
      const rules = Array.from(
        { length: 50 },
        (_, line) => `- Rule ${line}: keep the owner's standing instructions in mind.`,
      ).join("\n");
      write("CREW.md", `# Instructions\n\n${rules}\n`);
      expect(NodeFS.statSync(NodePath.join(folder, "CREW.md")).size).toBeGreaterThan(
        SPRINT_FILE_PREVIEW_BYTES,
      );
      runSessionStart();
      NodeFS.appendFileSync(
        NodePath.join(folder, "CREW.md"),
        "- Run a sol loop after big chunks.\n",
      );
      write(`${SPRINT_OWNER_EDITS_DIRECTORY}/CREW.md`, "");
      const crew = run();
      expect(crew).toContain(
        "Your owner changed CREW.md.\nIts new or changed lines:\n- Run a sol loop after big chunks.",
      );
      expect(crew).not.toContain("Rule 0:");

      write("context/shots/report.md", "report");
      write("context/shots/.DS_Store", "");
      const added = run();
      expect(added).toContain("Library files added, newest first:\nshots/report.md\n");
      expect(added).not.toContain(".DS_Store");
      write("context/shots/report.md", "report, revised");
      const at = (time: string) => new Date(`2020-01-01T00:00:00.${time}Z`);
      NodeFS.utimesSync(NodePath.join(folder, ".claude/library-seen"), at("100"), at("100"));
      NodeFS.utimesSync(NodePath.join(folder, "context/shots/report.md"), at("900"), at("900"));
      expect(run()).toContain(
        "Library files changed (read one when the work touches it):\nshots/report.md",
      );
      expect(runSessionStart()).toContain("Library files: 1, newest first:\nshots/report.md");

      // Imports load when the context is new, so that is when an @path is flagged, and only one
      // that names a file here: not one in backticks or a fenced block, a package scope, a commit
      // or a person.
      const warning = "an @path outside backticks loads that file into your context as well";
      NodeFS.writeFileSync(NodePath.join(folder, "context/in-a-fence.md"), "fenced");
      NodeFS.writeFileSync(NodePath.join(folder, "context/big-spec.md"), "spec");
      NodeFS.appendFileSync(
        NodePath.join(folder, SPRINT_MEMORY_FILE),
        "- 2026-11-29: Shared code is in @t3tools/shared and `@context/big-spec.md`. #599 merged @a42afa9.\n```\nsee @context/in-a-fence.md\n```\n~~~\nsee @context/in-a-fence.md\n~~~\n",
      );
      expect(runSessionStart()).not.toContain(warning);
      NodeFS.appendFileSync(
        NodePath.join(folder, SPRINT_MEMORY_FILE),
        "- 2026-11-29: see @context/big-spec.md.\n",
      );
      expect(runSessionStart()).toContain(`MEMORY.md: ${warning}. Rewrite it without the @.`);
      expect(run()).not.toContain(warning);
    } finally {
      NodeFS.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("shows the sprint the owner's newest card answers, however long the log", () => {
    // Real request keys run to about 400 characters, so only a few entries fit the preview.
    const key = (index: number) =>
      `mcp:launch:${"a".repeat(64)}:runtime-request:${"b".repeat(300)}:${index}`;
    const log = Array.from({ length: 9 }, (_, index) => index + 1).reduce(
      (text, index) =>
        withSprintAnswer(
          text,
          `2026-11-29 0${index}:00: Thread (${key(index)}): Which one? → "answer ${index}"`,
        ),
      "",
    );
    const { folder, write, runTurnHook: run } = sprintFolder(seeded);
    try {
      write("ANSWERS.md", log);
      write(`${SPRINT_OWNER_EDITS_DIRECTORY}/ANSWERS.md`, "");
      const shown = run();
      expect(shown).toContain("Your owner changed ANSWERS.md. It now reads:");
      expect(shown).toContain("answer 9");
      expect(shown).not.toContain('answer 1"');
    } finally {
      NodeFS.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("keeps every hook's output short enough to reach the sprint whole, saying where it cut", () => {
    const limit = SPRINT_HOOK_OUTPUT_LIMIT;
    const long = (label: string) =>
      Array.from(
        { length: 300 },
        (_, line) => `- 2026-11-28: ${label} line ${line}, long enough to count.`,
      ).join("\n");
    const { folder, write, runTurnHook, runSessionStart } = sprintFolder(seeded);
    try {
      write(SPRINT_PLAN_FILE, `# Plan\n\nGoal: Ship it\n${long("plan")}\n`);
      write("STATE.md", `# State\n\n## Open\n\n${long("state")}\n`);
      write(SPRINT_MEMORY_FILE, `# Memory\n\n${long("memory")}\n`);
      write("CREW.md", `# Instructions\n\n${long("crew")}\n`);
      for (let index = 0; index < 120; index += 1) {
        write(
          `context/${String(index).padStart(3, "0")}-a-report-with-a-rather-long-descriptive-name.md`,
          "x",
        );
      }
      // CLAUDE.md imports the plan, state and memory whole, so session start lists only the library.
      for (const file of [SPRINT_PLAN_FILE, "STATE.md", SPRINT_MEMORY_FILE]) {
        expect(seededFile("CLAUDE.md")).toContain(`\n@${file}\n`);
      }
      const started = runSessionStart();
      expect(started.length).toBeLessThan(limit);
      expect(started).not.toMatch(/Goal: Ship it|state line|memory line/);
      expect(started).toContain("Library files: 120, newest first:");
      expect(started).toContain("(List the folder for the rest.)");
      // The session start marked what it showed, so the first turn repeats none of it.
      expect(runTurnHook()).not.toMatch(/MEMORY\.md changed|Library files/);

      // A line added at the end of a long memory still reaches the sprint.
      NodeFS.appendFileSync(
        NodePath.join(folder, SPRINT_MEMORY_FILE),
        "- 2026-11-29: Newest fact.\n",
      );
      write("context/zz-new-report.md", "new");
      write(`${SPRINT_OWNER_EDITS_DIRECTORY}/CREW.md`, "");
      const turn = runTurnHook();
      expect(turn.length).toBeLessThan(limit);
      expect(turn).toContain(
        "MEMORY.md changed.\nIts new or changed lines:\n- 2026-11-29: Newest fact.",
      );
      expect(turn).toMatch(/MEMORY\.md is now \d+ KB, over its 8 KB budget/);
      expect(turn).toContain("Library files added, newest first:\nzz-new-report.md");
      expect(turn).toContain(
        `(Cut after ${SPRINT_FILE_PREVIEW_BYTES} bytes: read CREW.md for the rest.)`,
      );

      // With no copy of what was shown, a changed memory is shown whole, up to its cap.
      NodeFS.rmSync(NodePath.join(folder, ".claude/memory-seen.md"));
      const reshown = runTurnHook();
      expect(reshown.length).toBeLessThan(limit);
      expect(reshown).toContain(
        `(Cut after ${SPRINT_CHANGE_PREVIEW_BYTES} bytes: read MEMORY.md for the rest.)`,
      );

      // Everything at once still fits: what no longer does is named, owner edits first.
      NodeFS.rmSync(NodePath.join(folder, ".claude/memory-seen.md"));
      for (const file of ["CREW.md", SPRINT_PLAN_FILE, "STATE.md"]) {
        write(`${SPRINT_OWNER_EDITS_DIRECTORY}/${file}`, "");
      }
      write("context/zz-another-report.md", "new");
      const crowded = runTurnHook();
      expect(crowded.length).toBeLessThan(limit);
      expect(crowded).toContain("Your owner changed PLAN.md. It now reads:");
      expect(crowded).toContain("MEMORY.md changed. Read it before you act.");
      expect(crowded).toContain("Library files added, newest first:\nzz-another-report.md");
      expect(runTurnHook()).not.toMatch(/owner changed|MEMORY\.md changed|Library files/);
    } finally {
      NodeFS.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("has threads own their pull requests, short of merging, and save outputs to the library", () => {
    const crew = seededFile("CREW.md");
    expect(crew).toContain("watch_pull_request");
    expect(crew).toContain("Never merge a pull request");
    expect(crew).toContain("/scratch/sprints/composer-redesign-sprint/context");
    expect(seededFile("CLAUDE.md")).toContain("Merging waits for your owner's approval");
  });

  it("makes getting stuck threads to ready to merge the sprint's job, and owner calls cards", () => {
    const rules = seededFile("CLAUDE.md");
    expect(rules).toContain("## Keep work moving");
    expect(rules).toContain("unsticking it is your job, at any `Pace`");
    expect(rules).toContain("Moving a stuck thread on is not news by itself.");
    const crew = seededFile("CREW.md");
    expect(crew).toContain("Your work is done when your pull request is ready to merge");
    expect(crew).toContain("never leave the question at the end of a reply");
  });

  it("names the other projects the sprint touches in a file its rules import", () => {
    expect(seededFile("CLAUDE.md")).toContain(`\n@${SPRINT_PROJECTS_FILE}\n`);
    expect(seededFile(SPRINT_PROJECTS_FILE)).toContain("- Docs (id `project-docs`, at `/docs`)");
    // Only Claude Code expands the import; other providers read the files AGENTS.md names.
    expect(seededFile("AGENTS.md")).toContain(SPRINT_PROJECTS_FILE);
  });

  it("tells the sprint once when the owner renames it or changes its folders", () => {
    const { folder, write, runTurnHook: run, runSessionStart } = sprintFolder(seeded);
    try {
      run();
      write(
        "CLAUDE.md",
        seededFile("CLAUDE.md").replace("# Composer redesign", "# Composer polish"),
      );
      const edited = withoutSprintProject(
        withSprintProject(seededFile(SPRINT_PROJECTS_FILE), apiProject),
        "project-docs",
      );
      write(SPRINT_PROJECTS_FILE, edited);
      write(`${SPRINT_OWNER_EDITS_DIRECTORY}/${SPRINT_PROJECTS_FILE}`, "");
      write("CREW.md", "# Instructions\n");
      write(`${SPRINT_OWNER_EDITS_DIRECTORY}/CREW.md`, "");
      // A fresh session in between keeps the lines that went.
      runSessionStart();
      const told = run();
      expect(told).toContain("It is now called: Composer polish.");
      expect(told).toContain(
        "Your owner changed PROJECTS.md.\nIts new or changed lines:\n- API (id `project-api`, at `/api`)\nLines it no longer has:\n- Docs (id",
      );
      expect(told).toMatch(/Your owner changed CREW\.md\.\nLines it no longer has:\n/);
      const next = run();
      expect(next).not.toContain("Composer polish");
      expect(next).not.toContain("PROJECTS.md");
    } finally {
      NodeFS.rmSync(folder, { recursive: true, force: true });
    }
  });

  // fork-lead-compaction: the copy's hooks run in the sprint's folder while it keeps working.
  it("still shows the sprint what a background compaction's copy was shown", () => {
    const { folder, write, runTurnHook, runInCompactionCopy } = sprintFolder(seeded);
    try {
      runTurnHook();
      write("MEMORY.md", `${seededFile("MEMORY.md")}\n- The relay uses port 4555.\n`);
      write("context/report.md", "Done.");
      write(".claude/owner-edits/CREW.md", "");
      expect(runInCompactionCopy("SessionStart")).toContain("report.md");
      expect(runInCompactionCopy("UserPromptSubmit")).toBe("");
      const told = runTurnHook();
      expect(told).toContain("The relay uses port 4555.");
      expect(told).toContain("report.md");
      expect(told).toContain("Your owner changed CREW.md.");
    } finally {
      NodeFS.rmSync(folder, { recursive: true, force: true });
    }
  });

  /* fork:begin fork-lead-notes — see .fork/customizations.yaml#fork-lead-notes */
  it("tells project leads how to revise work without answering the owner’s question", () => {
    const { rules } = sprintRulesRefresh(identity, otherProjects);
    expect(rules).toContain('onQuestion: "now"');
    expect(rules).toContain("queue until the owner answers");
    expect(rules).toContain("Never answer or clear a question to pass a note");
  });
  /* fork:end fork-lead-notes */
  it("pins the generated rules to their version", () => {
    const { rules, replace } = sprintRulesRefresh(identity, otherProjects);
    const generated = [{ relativePath: "CLAUDE.md", contents: rules }, ...replace];
    const hash = NodeCrypto.createHash("sha256");
    for (const file of generated) hash.update(`${file.relativePath}\n${file.contents}\n`);
    expect(
      { version: SPRINT_RULES_VERSION, sha256: hash.digest("hex") },
      "A sprint's generated files changed. Raise SPRINT_RULES_VERSION in custom/sprints/sprintSeedFiles.ts so existing sprints get the new text (refreshSprintRules), then pin the new version and hash in PINNED_RULES here.",
    ).toEqual(PINNED_RULES);
  });

  it("brings older sprints' rules up to date from the sidebar", () => {
    expect(readSibling("../components/Sidebar.tsx")).toContain(
      "useRefreshSprintRules(sprintThreads, projectByKey);",
    );
  });

  it("has Pull requests, Context and Settings tabs, and binary library files reach the disk", () => {
    expect(SPRINT_PANEL_TABS.map((tab) => tab.label)).toEqual([
      "Threads",
      "Pull requests",
      "Context",
      "Settings",
    ]);
    expect(readSibling("../custom/sprints/useAddSprintContext.ts")).toContain(
      "encoding: file.encoding",
    );
    expect(readSibling("../../../server/src/workspace/WorkspaceFileSystem.ts")).toContain(
      'Buffer.from(input.contents, "base64")',
    );
  });

  it("offers starter prompts in an empty sprint", () => {
    expect(readSibling("../components/chat/MessagesTimeline.tsx")).toContain(
      "<SprintEmptyConversationOr",
    );
  });

  it("says under each thread card what its working line says", () => {
    const row = readSibling("../custom/bots/BotThreadsCard.tsx");
    expect(row).toContain("useBotThreadsRowLiveLine(");
    expect(row).toContain("statusLine={");
    expect(row).toContain("data-fork-bot-row-status");
    expect(row).toContain("useThreadMachine(thread.environmentId)");
    expect(row).toContain("arm={props.statusLine !== null}");
  });

  it("lets the owner pick the sprint's model in the dialog", () => {
    const dialog = readSibling("../custom/sprints/NewSprintDialog.tsx");
    expect(dialog).toContain("<SprintModelPicker");
    expect(dialog).toContain("useSprintModelChoices(");
    // Both project pickers are the new agent screen's project menu.
    expect(dialog.match(/<DraftProjectPicker\b/g)).toHaveLength(2);
    expect(readSibling("../custom/sprints/useSprintModelChoices.ts")).toContain(
      "withoutPromptInjectedLevels",
    );
  });

  it("keeps the routed project child on glass and restores its lead from the breadcrumb", () => {
    expect(readSibling("../components/Sidebar.tsx")).toContain("sprintChildRouteState(ref, view)");
    const chat = readSibling("../components/ChatView.tsx");
    expect(chat).toContain("{sprintSplit?.lead}");
    expect(chat).toContain("{sprintSplit?.breadcrumb}");
    const split = readSibling("../custom/sprints/useSprintThreadSplit.tsx");
    expect(split).toContain("sprintChildView(location.state, childKey)");
    expect(split).toContain("trackForkPanelLiquidGlass(column, row)");
    expect(split).toContain("childRef={owner}");
    expect(split).not.toContain("WorkspacePageHeader");
    expect(chat).toContain("const showChatHeader = !embedded || splitLead !== null");
    expect(split).toContain("<ProjectChatPanel");
    expect(readSibling("../custom/sprints/SprintPanel.tsx")).toContain("<ProjectChatPanel");
    const panel = readSibling("../custom/sprints/ProjectChatPanel.tsx");
    expect(panel).toContain("<PreviewPanelShell");
    expect(panel).toContain('storageKey: "t3code:fork:project-chat-width"');
    expect(panel).toContain('edge: "right"');
    expect(split.match(/onClick=\{reopen\}/g)).toHaveLength(2);
    expect(split).toContain('<SheetPopup side="left"');
  });

  it("keeps a sprint's header to details and its threads", () => {
    const chatView = readSibling("../components/ChatView.tsx");
    expect(chatView).toContain("showTerminalControl={forkSprintRef === null}");
    expect(chatView).toContain("showRightPanelControl={forkSprintRef === null}");
    // The Threads toggle stays in the cluster when the right panel's toggle is hidden.
    expect(readSibling("../components/chat/PanelLayoutControls.tsx")).toContain(
      "{botThreadsThreadRef !== undefined ? (",
    );
    expect(chatView).toContain("(forkSprintRef === null || splitPane.split) &&");
    expect(chatView).toContain("paneActions={forkSprintRef === null}");
  });

  it("opens sidebar children full width and returns to the project with that child in the panel", () => {
    const panel = readSibling("../custom/sprints/SprintPanel.tsx");
    expect(panel).toContain("<BotThreadsChildPanelBody");
    expect(readSibling("../custom/bots/BotThreadsChild.tsx")).toContain(
      "<BotThreadsChildConversation",
    );
    const sidebar = readSibling("../components/Sidebar.tsx");
    expect(sidebar).toContain('onOpen={(ref) => openSprintChild(ref, "full")}');
    expect(sidebar).toContain('openSprintChild(ref, "split")');
    const ref = { environmentId: sprintWork.environmentId, threadId: sprintWork.id };
    const key = scopedThreadKey(ref);
    const full = sprintChildRouteState(ref, "full");
    expect(sprintChildView(full, key)).toBe("full");
    expect(sprintChildView(full, "other")).toBeNull();
    expect(sprintChildView(sprintChildRouteState(ref, "split"), key)).toBe("split");
    expect(sprintChildView({ forkSprintChild: key }, key)).toBe("split");
    const split = readSibling("../custom/sprints/useSprintThreadSplit.tsx");
    expect(split).toContain("openInSprintPanel(owner, child)");
    expect(panel).toContain("actions.openSprintChild(ref)");
    expect(readSibling("../custom/bots/BotThreadsChild.tsx")).toContain(
      "onOpenThread={props.openThread}",
    );
    // Transcript rows and thread links reach the panel through the host the sprint's timeline gets.
    expect(readSibling("../custom/sprints/sprintThreadHost.tsx")).toContain(
      "openThread: (ref) => openInSprintPanel(sprintRef, ref),",
    );
    expect(readSibling("../components/ThreadContextChip.tsx")).toContain(
      "forkThreadHost?.openThread({ environmentId, threadId }) === true",
    );
    expect(readSibling("../custom/threadLaunchCards/ForkThreadLaunchCards.tsx")).toContain(
      "if (host?.openThread(threadRef) === true) return;",
    );
    const chatView = readSibling("../components/ChatView.tsx");
    expect(chatView).toContain("parentPanel={sideChatParentPanel}");
    expect(chatView).toContain("? sprintThreadHost(forkSprintRef)");
  });

  it("keeps sprint code out of the shared panel, the thread cards and thread links", () => {
    const sharedSprintImport = "@t3tools/client-runtime/fork-sprint-";
    const panel = readSibling("../custom/bots/BotThreadsPanel.tsx");
    expect(panel).not.toContain("../sprints/");
    expect(panel).not.toContain(sharedSprintImport);
    for (const file of [
      "../custom/threadLaunchCards/ForkThreadLaunchCards.tsx",
      "../custom/threadLaunchCards/ForkThreadRequestCard.tsx",
      "../custom/threadLaunchCards/threadLaunch.logic.ts",
      "../components/ThreadContextChip.tsx",
    ]) {
      expect(readSibling(file)).not.toMatch(/sprints\//);
      expect(readSibling(file)).not.toContain(sharedSprintImport);
    }
    // The launch and request reading they use, shared with iOS; a sprint import there is relative.
    for (const file of ["forkThreadLaunches.ts", "forkChildRequests.ts"]) {
      expect(readSibling(`../../../../packages/client-runtime/src/${file}`)).not.toMatch(
        /forkSprint/,
      );
    }
  });

  it("steers what the owner sends into a sprint's running turn", () => {
    const composer = readSibling("../components/chat/ChatComposer.tsx");
    expect(composer).toMatch(/forkIsSprint \|\|/);
  });

  it("keeps hidden and offline projects in place when reordering visible projects", () => {
    expect(
      moveSidebarSprint(
        new Set(["a", "offline", "b", "hidden", "c", "new"]),
        ["a", "b", "c", "new"],
        "new",
        "a",
      ),
    ).toEqual(["new", "offline", "a", "hidden", "b", "c"]);
  });

  it("draws the Sprints section and tags a new sprint `sprint` before `bot`", () => {
    const sidebar = readSibling("../components/Sidebar.tsx");
    expect(sidebar).toContain("<SidebarV2SprintsSection");
    // Hidden while empty, so the chrome's New sprint row owns the dialog that starts one.
    expect(sidebar).toContain('modePolicy.leadSection === "projects" && sprintThreads.length > 0;');
    expect(sidebar).toContain("const leadSection = !leadSectionShown ? null");
    expect(sidebar).toContain("{leadSection}");
    // Keep the filter available with every project hidden, but filter before even the folded
    // section picks its active card. The nested list also receives only checked projects.
    const section = readSibling("../custom/sprints/SidebarV2SprintsSection.tsx");
    expect(section).toContain("Show in sidebar");
    expect(sidebar).toContain("{...dragListeners}");
    expect(section).toContain("isSplitDragSurface(event)");
    expect(section).toContain("watchSplitPress(");
    expect(section).toContain("if (splitting) return [];");
    expect(section).toContain("sidebarV2ProjectSectionCollision(args)");
    expect(sidebar).toContain("Show threads");
    expect(sidebar).toMatch(/visibleSprints = visibleSectionThreads\(\s*shownSprints,/u);
    expect(sidebar).toMatch(/<SidebarV2SprintList\s+sprints=\{shownSprints\}/u);
    expect(sidebar).toContain("<SidebarV2CardSettingsMenu");
    expect(sidebar).toContain("renderTrailing={renderSprintsSectionSettings}");
    expect(sidebar).not.toContain("<NewSprintDialog");
    const rows = readSibling("../custom/SidebarV2ChromeRows.tsx");
    expect(rows).toContain("function ChromeNewSprintRow");
    expect(rows).toContain("<NewSprintDialog defaultProject={props.defaultProject}");
    expect(readSibling("../custom/sprints/useCreateSprint.ts")).toContain(
      "[FORK_SPRINT_TAG, FORK_BOT_THREAD_TAG]",
    );
  });
});
