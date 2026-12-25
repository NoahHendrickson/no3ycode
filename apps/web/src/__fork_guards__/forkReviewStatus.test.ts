// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
// oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog)
/** `.fork/customizations.yaml#fork-review-status`: a wait on a delegated review reads Reviewing. */
import * as NodeFS from "node:fs";

import { pendingReviewDriver } from "@t3tools/client-runtime/fork-review-status";
import { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import {
  delegatedRolePrefix,
  derivePendingBackgroundWork,
} from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  resolveSidebarV2CardStatusKind,
  sidebarV2CardTopStatus,
} from "../custom/sidebarV2CardStatus";
import { sidebarV2StatusBucketForKind } from "../custom/sidebarV2StatusGrouping";

const decodeTasks = Schema.decodeUnknownSync(Schema.Array(OrchestrationV2PendingBackgroundTask));

/** The review a client reads from a settled turn's delegated tasks, over the wire. */
const reviewOf = (
  ...tasks: ReadonlyArray<{ role: string; driver: string; origin?: string; ordinal?: number }>
) =>
  pendingReviewDriver({
    pendingBackgroundTasks: decodeTasks(
      derivePendingBackgroundWork({
        latestRun: { id: "run" as never, ordinal: 1, status: "completed" },
        providerThreads: [],
        turnItems: tasks.map(({ role, driver, origin = "app_owned", ordinal = 0 }, index) => ({
          id: `item-${index}`,
          type: "subagent",
          status: "running",
          title: "Folder tiles",
          prompt: `${delegatedRolePrefix(role)}\n\nRead the diff.`,
          driver: ProviderDriverKind.make(driver),
          origin,
          ordinal,
        })),
      }),
    ),
  });

describe("fork-review-status", () => {
  it("reads the reviewing provider from a delegated review, and from nothing else", () => {
    expect(reviewOf({ role: "review", driver: "codex" })).toBe("codex");
    expect(
      reviewOf({ role: "review", driver: "codex" }, { role: "review", driver: "antigravity" }),
    ).toBe("antigravity");
    // The shell's index reads run 10 ahead of run 9.
    expect(
      reviewOf(
        { role: "review", driver: "antigravity", ordinal: 10 },
        { role: "review", driver: "codex", ordinal: 9 },
      ),
    ).toBe("antigravity");
    expect(reviewOf({ role: "research", driver: "codex" })).toBeNull();
    expect(reviewOf({ role: "review", driver: "codex", origin: "provider_native" })).toBeNull();
  });

  it("opens the delegated task with the prefix the review is read from", () => {
    expect(
      NodeFS.readFileSync(
        new URL("../../../server/src/mcp/delegatedTaskModes.ts", import.meta.url),
        "utf8",
      ),
    ).toContain("delegatedRolePrefix(input.role)");
  });

  it("replaces Waiting only, stays in Working, and carries the reviewer", () => {
    const kind = (status: "waiting" | "working" | "input" | "ready") =>
      resolveSidebarV2CardStatusKind({
        status,
        isUnread: false,
        isWoke: false,
        hasPendingBackgroundTasks: true,
        isReviewing: true,
      });
    expect(kind("waiting")).toBe("review");
    expect(kind("working")).toBe("working");
    expect(kind("input")).toBe("input");
    expect(sidebarV2StatusBucketForKind("review")).toBe("working");
    expect(sidebarV2CardTopStatus("review", { goalActive: false, reviewDriver: "codex" })).toEqual({
      label: "Reviewing",
      mark: "review",
      reviewDriver: "codex",
    });
  });
});
