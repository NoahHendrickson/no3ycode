import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { createProjectRefIndex } from "@t3tools/client-runtime/fork-thread-sections";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import { resolveSidebarV2CardStatusKind, sidebarV2CardTopStatus } from "./sidebarV2CardStatus";
import { buildSidebarDraftShell } from "./sidebarV2DraftRows";
import { threadCardTitleRecedes } from "./sidebarV2RowPolicy";
import {
  buildSidebarV2StatusSections,
  createSidebarV2CompletedHoldTracker,
  groupSidebarV2StatusSections,
  nestStatusSectionsInProjects,
  projectStatusSectionKey,
  sidebarV2StatusBucketForKind,
  splitSidebarV2DraftsSection,
  visibleProjectStatusSections,
  type SidebarV2StatusBucket,
} from "./sidebarV2StatusGrouping";

const HOLD_MS = 5 * 60_000;

/** Applies one rebuild and returns the painted bucket of each key. */
function apply(
  tracker: ReturnType<typeof createSidebarV2CompletedHoldTracker>,
  buckets: Record<string, SidebarV2StatusBucket>,
  nowMs: number,
  openThreadKey: string | null = null,
) {
  return tracker.apply({ buckets: new Map(Object.entries(buckets)), openThreadKey, nowMs });
}

describe("createSidebarV2CompletedHoldTracker", () => {
  it("holds nothing on the first rebuild, so mounting never reshuffles", () => {
    const tracker = createSidebarV2CompletedHoldTracker(HOLD_MS);
    expect(apply(tracker, { a: "idle" }, 0).get("a")).toBe("idle");
  });

  it("holds a read completion until the delay passes after you leave", () => {
    const tracker = createSidebarV2CompletedHoldTracker(HOLD_MS);
    apply(tracker, { a: "done" }, 0);
    // Opened and read: the dot clears, the card stays in Completed.
    expect(apply(tracker, { a: "idle" }, 1_000, "a").get("a")).toBe("done");
    // Still open long past the delay: never released while you are on it.
    expect(apply(tracker, { a: "idle" }, 1_000 + HOLD_MS * 3, "a").get("a")).toBe("done");
    // Left at t; released only once the delay has run from there.
    const leftAt = 2_000 + HOLD_MS * 3;
    apply(tracker, { a: "idle" }, leftAt, null);
    expect(apply(tracker, { a: "idle" }, leftAt + HOLD_MS - 1).get("a")).toBe("done");
    expect(apply(tracker, { a: "idle" }, leftAt + HOLD_MS).get("a")).toBe("idle");
  });

  it("holds a run that finished while you were watching it", () => {
    const tracker = createSidebarV2CompletedHoldTracker(HOLD_MS);
    apply(tracker, { a: "working" }, 0, "a");
    expect(apply(tracker, { a: "idle" }, 1_000, "a").get("a")).toBe("done");
  });

  it("keeps a hold while the project scope hides the thread for a moment", () => {
    // The list is scope-filtered before it gets here: a thread missing from
    // one rebuild is usually scoped out, not gone.
    const tracker = createSidebarV2CompletedHoldTracker(HOLD_MS);
    apply(tracker, { a: "done" }, 0);
    apply(tracker, { a: "idle" }, 1_000);
    apply(tracker, {}, 2_000);
    expect(apply(tracker, { a: "idle" }, 3_000).get("a")).toBe("done");
  });

  it("keeps the open thread's hold while the project scope hides it for longer than the delay", () => {
    const tracker = createSidebarV2CompletedHoldTracker(HOLD_MS);
    apply(tracker, { a: "done" }, 0, "a");
    apply(tracker, { a: "idle" }, 1_000, "a");
    // Scoped out on every minute tick for six minutes, still open throughout.
    for (let second = 60; second <= 360; second += 60) apply(tracker, {}, second * 1_000, "a");
    expect(apply(tracker, { a: "idle" }, 361_000, "a").get("a")).toBe("done");
  });

  it("drops the hold as soon as the thread moves again", () => {
    const tracker = createSidebarV2CompletedHoldTracker(HOLD_MS);
    apply(tracker, { a: "done" }, 0);
    apply(tracker, { a: "idle" }, 1_000);
    apply(tracker, { a: "working" }, 2_000);
    expect(apply(tracker, { a: "working" }, 3_000).get("a")).toBe("working");
  });

  it("lets threads marked read from their header go straight to Idle, once", () => {
    const tracker = createSidebarV2CompletedHoldTracker(HOLD_MS);
    apply(tracker, { a: "done", b: "done" }, 0);
    tracker.skip("a");
    // Rebuilt before the visit lands: still skipped when it does.
    apply(tracker, { a: "done", b: "done" }, 500);
    const painted = apply(tracker, { a: "idle", b: "idle" }, 1_000);
    expect([painted.get("a"), painted.get("b")]).toEqual(["idle", "done"]);
    apply(tracker, { a: "done" }, 2_000);
    expect(apply(tracker, { a: "idle" }, 3_000).get("a")).toBe("done");
    // A visit that failed leaves the next read its hold.
    apply(tracker, { a: "done" }, 4_000);
    tracker.skip("a");
    tracker.unskip("a");
    expect(apply(tracker, { a: "idle" }, 5_000).get("a")).toBe("done");
  });

  it("does not start a hold for an idle thread you merely open", () => {
    const tracker = createSidebarV2CompletedHoldTracker(HOLD_MS);
    apply(tracker, { a: "idle" }, 0);
    expect(apply(tracker, { a: "idle" }, 1_000, "a").get("a")).toBe("idle");
  });

  it("forgets everything when reset, and starts again from a baseline", () => {
    const tracker = createSidebarV2CompletedHoldTracker(HOLD_MS);
    apply(tracker, { a: "done" }, 0);
    apply(tracker, { a: "idle" }, 1_000);
    tracker.reset();
    expect(apply(tracker, { a: "idle" }, 2_000).get("a")).toBe("idle");
  });
});

describe("resolveSidebarV2CardStatusKind", () => {
  const kind = (over: Partial<Parameters<typeof resolveSidebarV2CardStatusKind>[0]>) =>
    resolveSidebarV2CardStatusKind({
      status: "ready",
      isUnread: false,
      isWoke: false,
      hasPendingBackgroundTasks: false,
      reviewDriver: null,
      ...over,
    });

  it("lets live and blocked statuses outrank read state", () => {
    expect(kind({ status: "approval", isUnread: true, isWoke: true })).toBe("approval");
    expect(kind({ status: "waiting", hasPendingBackgroundTasks: true })).toBe("waiting");
  });

  it("ranks woke over done, and both over a commands-only roster", () => {
    expect(kind({ isWoke: true, isUnread: true })).toBe("woke");
    expect(kind({ isUnread: true, hasPendingBackgroundTasks: true })).toBe("done");
    expect(kind({ hasPendingBackgroundTasks: true })).toBe("monitoring");
    expect(kind({})).toBeNull();
  });
});

describe("sidebarV2StatusBucketForKind", () => {
  it("puts anything waiting on you, failures included, in Needs input", () => {
    for (const entry of ["approval", "input", "failed", "limited"] as const) {
      expect(sidebarV2StatusBucketForKind(entry)).toBe("input");
    }
  });

  it("treats a woken snooze as a result to look at, not a blocked agent", () => {
    expect(sidebarV2StatusBucketForKind("woke")).toBe("done");
  });

  it("keeps background work that will wake the agent in Working", () => {
    expect(sidebarV2StatusBucketForKind("waiting")).toBe("working");
  });

  it("files a commands-only roster under Idle, unlike its card mark", () => {
    expect(sidebarV2StatusBucketForKind("monitoring")).toBe("idle");
  });

  it.each(["connecting", "reconnecting", "offline"] as const)(
    "keeps a %s thread with live work, without a mark",
    (status) => {
      const kind = resolveSidebarV2CardStatusKind({
        status,
        isUnread: false,
        isWoke: false,
        hasPendingBackgroundTasks: false,
        reviewDriver: null,
      });
      expect(kind).toBe("connection");
      expect(sidebarV2StatusBucketForKind(kind)).toBe("working");
      expect(sidebarV2CardTopStatus(kind, { goalActive: false, reviewDriver: null })).toBeNull();
    },
  );
});

describe("groupSidebarV2StatusSections", () => {
  const environmentId = EnvironmentId.make("local");
  const thread = (
    id: string,
    createdAt: string,
    options: { sentAt?: string; projectId?: string } = {},
  ) => ({
    id: ThreadId.make(id),
    environmentId,
    projectId: ProjectId.make(options.projectId ?? "p1"),
    createdAt,
    unsettledAt: null,
    latestRun: null,
    latestUserAuthoredMessageAt: options.sentAt ?? null,
  });

  it("orders sections input, done, working, idle and drops empty ones", () => {
    const result = groupSidebarV2StatusSections({
      threads: [
        thread("idle", "2026-01-01T00:00:00.000Z"),
        thread("working", "2026-01-01T00:00:00.000Z"),
        thread("input", "2026-01-01T00:00:00.000Z"),
      ],
      bucketOf: (entry) => entry.id as SidebarV2StatusBucket,
    });
    expect(result.map((section) => section.status)).toEqual(["input", "working", "idle"]);
    expect(result.every((section) => section.kind === "status")).toBe(true);
  });

  it("lists Working by your last send and the rest newest return first", () => {
    const result = groupSidebarV2StatusSections({
      threads: [
        thread("old-send", "2026-01-01T00:00:00.000Z", { sentAt: "2026-01-02T00:00:00.000Z" }),
        thread("new-send", "2026-01-01T00:00:00.000Z", { sentAt: "2026-01-03T00:00:00.000Z" }),
        thread("older", "2026-01-01T00:00:00.000Z"),
        thread("newer", "2026-01-05T00:00:00.000Z"),
      ],
      bucketOf: (entry) => (entry.id.endsWith("send") ? "working" : "idle"),
    });
    expect(result.map((section) => section.threads.map((entry) => entry.id))).toEqual([
      ["new-send", "old-send"],
      ["newer", "older"],
    ]);
  });

  it("counts each section's cards while the section is whole", () => {
    const [section] = groupSidebarV2StatusSections({
      threads: [
        thread("a", "2026-01-01T00:00:00.000Z"),
        thread("b", "2026-01-01T00:00:00.000Z"),
        thread("c", "2026-01-01T00:00:00.000Z"),
      ],
      bucketOf: () => "idle",
    });
    expect(section?.threadCount).toBe(3);
  });
});

describe("buildSidebarV2StatusSections", () => {
  const environmentId = EnvironmentId.make("local");
  const shell = (id: string, createdAt: string) =>
    buildSidebarDraftShell({
      draft: {
        threadId: ThreadId.make(id),
        environmentId,
        projectId: ProjectId.make("p1"),
        logicalProjectKey: "p1",
        createdAt,
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: "main",
        worktreePath: null,
        envMode: "local",
        startFromOrigin: false,
        promotedTo: null,
      },
      modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
    });
  const keyOf = (id: string) => scopedThreadKey(scopeThreadRef(environmentId, ThreadId.make(id)));
  const build = (threads: ReturnType<typeof shell>[], draftIds: readonly string[]) =>
    buildSidebarV2StatusSections({
      threads,
      localLastVisitedAtById: {},
      now: "2026-01-02T00:00:00.000Z",
      openThreadKey: null,
      holds: createSidebarV2CompletedHoldTracker(HOLD_MS),
      isDraft: (threadKey) => draftIds.some((id) => keyOf(id) === threadKey),
    });

  it("puts unsent drafts in a Drafts section ahead of every status, newest first", () => {
    const result = build(
      [
        shell("older-draft", "2026-01-01T00:00:00.000Z"),
        shell("server", "2026-01-01T12:00:00.000Z"),
        shell("newer-draft", "2026-01-01T06:00:00.000Z"),
      ],
      ["older-draft", "newer-draft"],
    );
    expect(result.map((section) => section.status)).toEqual(["drafts", "idle"]);
    expect(result[0]?.threads.map((thread) => thread.id)).toEqual(["newer-draft", "older-draft"]);
  });
});

describe("splitSidebarV2DraftsSection", () => {
  it("takes the Drafts section out by name and keeps the rest in order", () => {
    const sections = [
      { kind: "status", status: "input" },
      { kind: "status", status: "drafts" },
      { kind: "status", status: "idle" },
    ] as const;
    const { draftsSection, listSections } = splitSidebarV2DraftsSection(sections);
    expect(draftsSection).toBe(sections[1]);
    expect(listSections.map((section) => section.status)).toEqual(["input", "idle"]);
  });

  it("leaves project sections whole", () => {
    const sections = [{ kind: "project" }, { kind: "project" }] as const;
    const { draftsSection, listSections } = splitSidebarV2DraftsSection(sections);
    expect(draftsSection).toBeNull();
    expect(listSections).toBe(sections);
  });
});

describe("threadCardTitleRecedes under a status section", () => {
  const recedes = (statusSection: SidebarV2StatusBucket, isActive = false, isSelected = false) =>
    threadCardTitleRecedes({ isDone: false, isIdle: false, isActive, isSelected, statusSection });

  it("keeps only Needs input and Completed titles bright", () => {
    expect(recedes("input")).toBe(false);
    expect(recedes("done")).toBe(false);
    expect(recedes("working")).toBe(true);
    expect(recedes("idle")).toBe(true);
    expect(recedes("drafts")).toBe(true);
  });

  it("never dims the open or selected card", () => {
    expect(recedes("idle", true)).toBe(false);
    expect(recedes("working", false, true)).toBe(false);
  });
});

describe("nestStatusSectionsInProjects", () => {
  const thread = (id: string, projectId: string) => ({ id, environmentId: "local", projectId });
  const group = (projectId: string) => ({
    projectKey: projectId,
    displayName: projectId,
    memberProjectRefs: [{ environmentId: "local", projectId }],
  });
  const status = <T>(bucket: SidebarV2StatusBucket, threads: readonly T[]) => ({
    kind: "status" as const,
    header: null,
    status: bucket,
    threads,
    threadCount: threads.length,
  });
  const projectGroups = [group("p1"), group("p2")];
  const nested = nestStatusSectionsInProjects({
    sections: [
      status("input", [thread("b1", "p2")]),
      status("working", [thread("a1", "p1"), thread("b2", "p2")]),
      status("idle", [thread("a2", "p1"), thread("x", "gone")]),
    ],
    projectGroups,
    projectRefIndex: createProjectRefIndex(projectGroups),
  });

  it("keeps status order inside each folder, drops empty statuses and loses no thread", () => {
    expect(
      nested.map((folder) => [
        folder.header?.displayName,
        folder.threads.map((entry) => entry.id),
        folder.statusSections.map((section) => [section.status, section.threadCount]),
      ]),
    ).toEqual([
      [
        "p1",
        ["a1", "a2"],
        [
          ["working", 1],
          ["idle", 1],
        ],
      ],
      [
        "p2",
        ["b1", "b2"],
        [
          ["input", 1],
          ["working", 1],
        ],
      ],
      [null, ["x"], [["idle", 1]]],
    ]);
  });

  it("folds a status in one folder only, keeping the open thread", () => {
    const paint = (projectKey: string, index: number, openId: string | null) =>
      visibleProjectStatusSections({
        projectKey,
        statusSections: nested[index]!.statusSections,
        collapsedKeys: new Set([projectStatusSectionKey("p1", "working")]),
        keepThread: (entry) => entry.id === openId,
      }).map((section) => section.threads.map((entry) => entry.id));
    expect(paint("p1", 0, null)).toEqual([[], ["a2"]]);
    expect(paint("p1", 0, "a1")).toEqual([["a1"], ["a2"]]);
    expect(paint("p2", 1, null)).toEqual([["b1"], ["b2"]]);
  });
});
