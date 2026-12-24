/**
 * A project's models for new threads, shown as clicked while PLAN.md catches up — see
 * `.fork/customizations.yaml#fork-sprints`. Clicks can outrun the writes, so each one is checked
 * against the list it was made on rather than the file as last read.
 */
import {
  parseSprintThreadModels,
  withSprintThreadModel,
} from "@t3tools/client-runtime/fork-sprint-threads";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { useRef, useState } from "react";

type Models = readonly ModelSelection[];

export function useThreadModelSaves(input: {
  /** PLAN.md's list as last read; empty when it has none. */
  readonly stored: Models;
  /** Rewrites PLAN.md from a fresh read, one at a time; false when that failed. */
  readonly rewrite: (change: (current: string) => string) => Promise<boolean>;
  /** Nothing was saved, and the list is back to PLAN.md's. "moved": someone else changed it. */
  readonly onRejected: (reason: "moved" | "failed") => void;
}) {
  const [pending, setPending] = useState<Models | null>(null);
  const latest = useRef(0);
  // A write behind the shown list failed, so a later one finds PLAN.md without it.
  const failed = useRef(false);
  const save = async (next: Models) => {
    const base = JSON.stringify(pending ?? input.stored);
    const turn = ++latest.current;
    setPending(next);
    let moved = false;
    const written = await input.rewrite((current) => {
      moved = JSON.stringify(parseSprintThreadModels(current)) !== base;
      return moved ? current : withSprintThreadModel(current, next);
    });
    if (!written) failed.current = true;
    // A later click was made on this one's list, so it settles for both.
    if (turn !== latest.current) return;
    const reason = failed.current ? "failed" : "moved";
    failed.current = false;
    setPending(null);
    if (!written || moved) input.onRejected(reason);
  };
  return { models: pending ?? input.stored, saving: pending !== null, save };
}
