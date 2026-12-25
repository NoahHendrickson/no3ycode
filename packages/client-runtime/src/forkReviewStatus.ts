/**
 * The Reviewing status: a thread whose agent ended its turn to wait on a delegated review — see
 * `.fork/customizations.yaml#fork-review-status`. Shared by the Mac sidebar and iOS.
 */
import type { EnvironmentThreadShell } from "./state/models.ts";

/** The driver running the thread's review; null for none. The server marks one task at most. */
export function pendingReviewDriver(
  thread: Pick<EnvironmentThreadShell, "pendingBackgroundTasks">,
): string | null {
  for (const task of thread.pendingBackgroundTasks) {
    if (task.kind === "subagent" && task.forkReviewDriver !== undefined) {
      return task.forkReviewDriver;
    }
  }
  return null;
}

/** The colour a reviewing driver takes, named; each client's theme holds the values. */
export type ReviewTone = "codex" | "claude" | "neon";

const REVIEW_TONES: Readonly<Record<string, ReviewTone>> = {
  codex: "codex",
  claudeAgent: "claude",
  antigravity: "neon",
};

/** Null draws in the surface's text ink. */
export const reviewTone = (driver: string | null): ReviewTone | null =>
  driver === null ? null : (REVIEW_TONES[driver] ?? null);

/** A project keeps these over a working child; its other quiet statuses read Working instead. */
export const keepsStatusOverWorkingChild = (kind: string | null): boolean =>
  kind === "review" || kind === "done" || kind === "woke";
