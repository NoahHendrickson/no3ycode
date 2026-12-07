/**
 * Noting the owner's answers in a sprint's ANSWERS.md, which its turn hook shows the sprint — see
 * `.fork/customizations.yaml#fork-sprints`. Shared by the Mac and iOS, each with its own file access.
 */
import * as DateTime from "effect/DateTime";

import {
  SPRINT_ANSWERS_FILE,
  type SprintAnswer,
  sprintAnswerLine,
  withSprintAnswer,
} from "./forkSprintThreads.ts";
import type { AtomCommandResult } from "./state/runtime.ts";

export interface SprintAnswerNote {
  readonly threadTitle: string;
  /** The work report's `threadId:requestId`. */
  readonly reportKey: string;
  readonly answers: ReadonlyArray<SprintAnswer>;
}

/** ANSWERS.md is read, appended to and written back, so one sprint's notes go one at a time:
    two quick answers would otherwise both read the same log and the second drop the first. */
const answerLogQueues = new Map<string, Promise<void>>();

/** Notes an answer the owner gave one of the sprint's threads, keyed by the request, and reads the
    log again so the settled card shows it. */
export function noteForkSprintAnswer<E>(
  sprint: {
    readonly folder: { readonly environmentId: string; readonly cwd: string };
    /** Reads a file of the folder past any cache. */
    readonly read: (relativePath: string) => Promise<
      AtomCommandResult<
        {
          readonly contents: string;
          readonly truncated: boolean;
          readonly exists?: boolean | undefined;
        },
        E
      >
    >;
    /** Writes a file of the folder so that the sprint hears of it; whether it was written. */
    readonly write: (relativePath: string, contents: string) => Promise<boolean>;
  },
  note: SprintAnswerNote,
): Promise<void> {
  const queueKey = `${sprint.folder.environmentId}\n${sprint.folder.cwd}`;
  const append = async () => {
    const read = await sprint.read(SPRINT_ANSWERS_FILE);
    // A failed or cut read is not an empty log: writing after it would drop the earlier answers.
    if (read._tag !== "Success" || read.value.truncated) return;
    const log = read.value.exists === false ? "" : read.value.contents;
    const stamp = DateTime.formatIso(DateTime.nowUnsafe()).slice(0, 16).replace("T", " ");
    const line = `${stamp}: ${note.threadTitle} (${note.reportKey}): ${sprintAnswerLine(note.answers)}`;
    const written = await sprint.write(SPRINT_ANSWERS_FILE, withSprintAnswer(log, line));
    if (written) await sprint.read(SPRINT_ANSWERS_FILE);
  };
  // The queue holds only settled promises, so one failed note never stops the next.
  const next = (answerLogQueues.get(queueKey) ?? Promise.resolve()).then(append);
  const settled = next.catch(() => {});
  answerLogQueues.set(queueKey, settled);
  void settled.then(() => {
    if (answerLogQueues.get(queueKey) === settled) answerLogQueues.delete(queueKey);
  });
  return next;
}
