/**
 * How a sprint hosts the threads its conversation names — see `.fork/customizations.yaml#fork-sprints`
 * and `#fork-thread-launch-cards`. A thread opens in the sprint's panel, an answer the owner gives
 * from a card is noted in ANSWERS.md, and a settled card reads that answer back.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import type { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { readThreadShell, useQuietThreadShell } from "~/state/entities";
import { projectEnvironment } from "~/state/projects";

import type { HostFolder } from "@t3tools/client-runtime/fork-host-folder-files";
import { noteForkSprintAnswer } from "@t3tools/client-runtime/fork-sprint-answers";
import { useChildAnswers } from "../threadLaunchCards/childAnswers";
import { ForkAnsweredRequestCard } from "../threadLaunchCards/ForkThreadRequestCard";
import type { ForkThreadHost } from "../threadLaunchCards/forkThreadHost";
import type { ReactNode } from "react";
import { openInSprintPanel } from "./sprintPanelState";
import { SPRINT_ANSWERS_FILE, sprintAnswersFor } from "@t3tools/client-runtime/fork-sprint-threads";

function sprintFolderOf(shell: EnvironmentThreadShell | null): HostFolder | null {
  return shell === null || shell.worktreePath === null
    ? null
    : { environmentId: shell.environmentId, cwd: shell.worktreePath };
}

const NO_LOG = Atom.make(AsyncResult.initial<ProjectReadFileResult, never>(false)).pipe(
  Atom.withLabel("sprint-answers:none"),
);

/** A settled card: the question and the owner's answer, from ANSWERS.md when they gave it on the
    sprint's card, else from the thread's own record of it; else `fallback`. */
function SprintAnsweredRequest(props: {
  readonly thread: EnvironmentThreadShell;
  readonly reportKey: string;
  readonly requestId: RuntimeRequestId | null;
  readonly hostRef: ScopedThreadRef | null;
  readonly kind: "question" | "approval";
  readonly fallback: ReactNode;
}) {
  const folder = sprintFolderOf(useQuietThreadShell(props.hostRef));
  const result = useAtomValue(
    folder === null
      ? NO_LOG
      : projectEnvironment.readFile({
          environmentId: folder.environmentId,
          input: { cwd: folder.cwd, relativePath: SPRINT_ANSWERS_FILE, allowMissing: true },
        }),
  );
  const file = AsyncResult.getOrElse(result, () => null);
  const loaded = folder === null || file !== null;
  const logged =
    file === null || file.exists === false
      ? null
      : sprintAnswersFor(file.contents, props.reportKey);
  // Answered in the thread itself, the log has no line for it.
  const recorded = useChildAnswers(
    props.thread,
    loaded && logged === null ? props.requestId : null,
    props.kind,
  );
  const answers = logged ?? recorded;
  if (!loaded) return null;
  return answers === null ? (
    props.fallback
  ) : (
    <ForkAnsweredRequestCard
      thread={props.thread}
      hostRef={props.hostRef}
      kind={props.kind}
      answers={answers}
    />
  );
}

/** One per sprint, so the timeline's context value holds still across renders. */
const hosts = new Map<string, ForkThreadHost>();

/** The sprint's host, for its timeline (ThreadTimeline's forkThreadHost). */
export function sprintThreadHost(sprintRef: ScopedThreadRef): ForkThreadHost {
  const key = scopedThreadKey(sprintRef);
  const known = hosts.get(key);
  if (known !== undefined) return known;
  const host: ForkThreadHost = {
    hostRef: sprintRef,
    delegatedQuestionOf: () => null,
    openThread: (ref) => openInSprintPanel(sprintRef, ref),
    onAnswered: (thread, requestId, answers) => {
      const folder = sprintFolderOf(readThreadShell(sprintRef));
      if (folder === null) return;
      const access = { registry: appAtomRegistry, projects: projectEnvironment };
      void noteForkSprintAnswer(access, folder, {
        threadTitle: thread.title,
        reportKey: `${thread.id}:${requestId}`,
        answers,
      });
    },
    AnsweredRequest: SprintAnsweredRequest,
  };
  hosts.set(key, host);
  return host;
}
