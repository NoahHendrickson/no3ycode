/**
 * The Reviewing status: a thread whose agent ended its turn to wait on a delegated review — see
 * `.fork/customizations.yaml#fork-review-status`. Shared by the Mac sidebar and iOS.
 */
import type { EnvironmentThreadShell } from "./state/models.ts";

/** The driver running the thread's review, the last one started when several run; null for none. */
export function pendingReviewDriver(
  thread: Pick<EnvironmentThreadShell, "pendingBackgroundTasks">,
): string | null {
  const review = thread.pendingBackgroundTasks.findLast(
    (task) => task.kind === "subagent" && task.forkReviewDriver !== undefined,
  );
  return review?.kind === "subagent" ? (review.forkReviewDriver ?? null) : null;
}

/** The mark's colour per reviewing driver; any other draws in the surface's text ink. */
const REVIEW_TONES: Readonly<Record<string, { readonly light: string; readonly dark: string }>> = {
  // The Codex cloud mark's ink.
  codex: { light: "#8680ff", dark: "#8680ff" },
  claudeAgent: { light: "#d97757", dark: "#d97757" },
  // Tailwind teal-700 / 500, the hue of an Antigravity subagent link.
  antigravity: { light: "#0f766e", dark: "#14b8a6" },
};

export const reviewTone = (driver: string | null) =>
  driver === null ? null : (REVIEW_TONES[driver] ?? null);
