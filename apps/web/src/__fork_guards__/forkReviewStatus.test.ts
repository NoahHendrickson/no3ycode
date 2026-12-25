// oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog)
/** `.fork/customizations.yaml#fork-review-status`: a wait on a delegated review reads Reviewing. */
import { pendingReviewDriver } from "@t3tools/client-runtime/fork-review-status";
import { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { derivePendingBackgroundWork } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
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
  ...tasks: ReadonlyArray<{ driver: string; ordinal: number; forkReview?: true }>
) =>
  pendingReviewDriver({
    pendingBackgroundTasks: decodeTasks(
      derivePendingBackgroundWork({
        latestRun: { id: "run" as never, ordinal: 1, status: "completed" },
        providerThreads: [],
        turnItems: tasks.map(({ driver, ...task }, index) => ({
          id: `item-${index}`,
          type: "subagent",
          status: "running",
          title: "Folder tiles",
          driver: ProviderDriverKind.make(driver),
          origin: "app_owned",
          ...task,
        })),
      }),
    ),
  });

describe("fork-review-status", () => {
  it("reads the reviewing provider from a delegated review, and from nothing else", () => {
    const codex = { driver: "codex", ordinal: 9, forkReview: true } as const;
    const neon = { driver: "antigravity", ordinal: 10, forkReview: true } as const;
    expect(reviewOf(codex)).toBe("codex");
    // The shell reads run 10 ahead of run 9, so the newest review can come in either place.
    expect(reviewOf(codex, neon)).toBe("antigravity");
    expect(reviewOf(neon, codex)).toBe("antigravity");
    expect(reviewOf({ driver: "codex", ordinal: 1 })).toBeNull();
  });

  it("replaces Waiting only, stays in Working, and carries the reviewer", () => {
    const kind = (status: "waiting" | "working" | "input" | "ready") =>
      resolveSidebarV2CardStatusKind({
        status,
        isUnread: false,
        isWoke: false,
        hasPendingBackgroundTasks: true,
        reviewDriver: "codex",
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
