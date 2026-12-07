/**
 * A thread's open question or approval, answered from its project's chat on the phone — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. The Mac's childRequestControls on the
 * phone's state. Only a card on screen follows its thread's detail. Picks go in the thread's own
 * drafts, so they are there when the thread opens, and back here.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  childRequestPendingOf,
  createForkChildRequestAtoms,
  type ForkRequestAnswer,
  givenApprovalAnswer,
  givenQuestionAnswers,
  pendingRequestFor,
} from "@t3tools/client-runtime/fork-child-requests";
import { noteForkSprintAnswer } from "@t3tools/client-runtime/fork-sprint-answers";
import {
  SPRINT_ANSWERS_FILE,
  sprintAnswersFor,
  sprintOwnerEditMarker,
} from "@t3tools/client-runtime/fork-sprint-threads";
import { buildPendingUserInputAnswers } from "@t3tools/client-runtime/state/pending-user-input";
import {
  type AtomCommandResult,
  executeAtomQuery,
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  seedUserInputDraftAnswers,
  userInputDraftKey,
} from "@t3tools/client-runtime/state/thread-requests";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ProjectReadFileResult,
  type ProviderApprovalDecision,
  type RuntimeRequestId,
} from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import * as Haptics from "expo-haptics";
import { useState } from "react";

import * as Dialog from "../src/components/ui/Dialog";
import { m } from "../src/i18n/messages";
import { appAtomRegistry } from "../src/state/atom-registry";
import { projectEnvironment } from "../src/state/projects";
import { useEnvironmentScope } from "../src/state/session";
import {
  environmentThreadDetails,
  environmentThreadShells,
  threadEnvironment,
} from "../src/state/threads";
import { useAtomCommand } from "../src/state/use-atom-command";
import {
  collectAnsweredRequestDrafts,
  setUserInputDraftCustomAnswer,
  setUserInputDraftOption,
  userInputDraftsByRequestKeyAtom,
} from "../src/state/use-selected-thread-requests";
import { no3yQuestionAfterSelect } from "./no3yQuestionPaging";
import type { No3yFeedHost } from "./no3yTimelineCards";

const { requestStatusAtom, answersAtom } = createForkChildRequestAtoms(
  environmentThreadDetails.stateAtom,
);

const refOf = (thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) =>
  scopeThreadRef(thread.environmentId, thread.id);

/** Whether the thread still waits on `requestId`; null while its detail loads. */
export function useNo3yRequestPending(
  thread: EnvironmentThreadShell,
  requestId: RuntimeRequestId,
): boolean | null {
  return childRequestPendingOf(
    useAtomValue(requestStatusAtom(refOf(thread), requestId)),
    requestId,
    thread.source.pendingRuntimeRequest?.id ?? null,
  );
}

interface HostFolder {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}

const readAnswers = ({ environmentId, cwd }: HostFolder, relativePath: string) =>
  projectEnvironment.readFile({ environmentId, input: { cwd, relativePath, allowMissing: true } });

const writeFile = async (
  { environmentId, cwd }: HostFolder,
  relativePath: string,
  contents: string,
) =>
  (
    await runAtomCommand(
      appAtomRegistry,
      projectEnvironment.writeFile,
      { environmentId, input: { cwd, relativePath, contents } },
      { label: projectEnvironment.writeFile.label, reportFailure: false },
    )
  )._tag === "Success";

/** Notes an answer in the sprint's ANSWERS.md, as the Mac does; a coordinator keeps no record. */
function noteAnswer(
  host: No3yFeedHost,
  thread: EnvironmentThreadShell,
  requestId: RuntimeRequestId,
  answers: ReadonlyArray<ForkRequestAnswer>,
) {
  if (host.kind !== "sprint") return;
  const cwd = appAtomRegistry.get(
    environmentThreadShells.threadShellAtom(scopeThreadRef(host.environmentId, host.threadId)),
  )?.worktreePath;
  if (cwd == null) return;
  const folder = { environmentId: host.environmentId, cwd };
  void noteForkSprintAnswer(
    {
      folder,
      read: (path) =>
        executeAtomQuery(appAtomRegistry, readAnswers(folder, path), {
          reportFailure: false,
          refresh: true,
        }),
      write: async (path, contents) => {
        const written = await writeFile(folder, path, contents);
        // The marker has the sprint's turn hook show it the new text.
        if (written) {
          await writeFile(folder, sprintOwnerEditMarker(path), `${new Date().toISOString()}\n`);
        }
        return written;
      },
    },
    { threadTitle: thread.title, reportKey: `${thread.id}:${requestId}`, answers },
  );
}

const NO_LOG = Atom.make(AsyncResult.initial<ProjectReadFileResult, never>(false));

/** What the owner answered a settled request: from the sprint's ANSWERS.md when they gave it on a
    card, else from the thread's own record. "loading" until the log has been read. */
export function useNo3yGivenAnswers(
  host: No3yFeedHost,
  thread: EnvironmentThreadShell,
  request: {
    readonly reportKey: string;
    readonly requestId: RuntimeRequestId | null;
    readonly kind: "question" | "approval";
  },
): ReadonlyArray<ForkRequestAnswer> | "loading" | null {
  const cwd =
    useAtomValue(
      environmentThreadShells.quietThreadShellAtom(
        scopeThreadRef(host.environmentId, host.threadId),
      ),
      (shell) => shell?.worktreePath ?? null,
    ) ?? null;
  const folder =
    host.kind === "sprint" && cwd !== null ? { environmentId: host.environmentId, cwd } : null;
  const log = useAtomValue(folder === null ? NO_LOG : readAnswers(folder, SPRINT_ANSWERS_FILE));
  const file = AsyncResult.getOrElse(log, () => null);
  const loaded = folder === null || file !== null || AsyncResult.isFailure(log);
  const logged =
    file === null || file.exists === false
      ? null
      : sprintAnswersFor(file.contents, request.reportKey);
  const recorded = useAtomValue(
    answersAtom(refOf(thread), loaded && logged === null ? request.requestId : null, request.kind),
  );
  return loaded ? (logged ?? recorded) : "loading";
}

/** Sends one request's answer at a time; a failure shows `failureTitle`, an interrupt not. */
function useOneResponse() {
  const [responding, setResponding] = useState(false);
  const run = async <A, E>(
    send: () => Promise<AtomCommandResult<A, E>>,
    failureTitle: string,
  ): Promise<boolean> => {
    if (responding) return false;
    setResponding(true);
    const result = await send();
    setResponding(false);
    if (result._tag === "Success") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return true;
    }
    if (!isAtomCommandInterrupted(result)) {
      Dialog.alert(
        failureTitle,
        errorDisplayMessage(squashAtomCommandFailure(result), m) ?? undefined,
      );
    }
    return false;
  };
  return { responding, run };
}

// Which of a request's questions is on show, kept while its card is off screen.
const questionIndexAtom = Atom.make<Readonly<Record<string, number>>>({}).pipe(
  Atom.keepAlive,
  Atom.withLabel("no3y-child-question-index"),
);

/** The thread's open question `requestId`, answered from here; null once it has none, or while it
    loads. `onSettled` runs once an answer or a dismissal went through. */
export function useNo3yChildQuestion(
  host: No3yFeedHost,
  thread: EnvironmentThreadShell,
  requestId: RuntimeRequestId,
  onSettled: () => void,
) {
  const requests = useAtomValue(environmentThreadDetails.pendingRequestsAtom(refOf(thread)));
  const canOperate = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToUserInput, { reportFailure: false });
  const dismissInput = useAtomCommand(threadEnvironment.dismissUserInput, { reportFailure: false });
  const { responding, run } = useOneResponse();
  const draftKey = userInputDraftKey(thread.environmentId, thread.id, requestId);
  const stored = useAtomValue(userInputDraftsByRequestKeyAtom, (drafts) => drafts[draftKey]);
  const savedIndex = useAtomValue(questionIndexAtom, (indexes) => indexes[draftKey] ?? 0);
  const input = pendingRequestFor(requests?.userInputs ?? [], requestId);
  if (input === undefined) return null;
  const { questions } = input;
  const index = Math.min(savedIndex, Math.max(0, questions.length - 1));
  const question = questions[index];
  if (question === undefined) return null;
  const drafts = seedUserInputDraftAnswers(questions, stored ?? {});
  const answers = buildPendingUserInputAnswers(questions, drafts);
  const canAnswer = canOperate && input.responseCapability !== "not_resumable" && !responding;
  const setIndex = (next: number) =>
    appAtomRegistry.update(questionIndexAtom, (indexes) => ({ ...indexes, [draftKey]: next }));
  const settled = () => {
    collectAnsweredRequestDrafts(thread.environmentId, thread.id, requestId);
    onSettled();
  };
  return {
    question,
    index,
    count: questions.length,
    draft: drafts[question.id],
    /** Its provider is gone, so nobody can answer it. */
    stale: input.responseCapability === "not_resumable",
    dismissible: input.dismissible === true && canOperate,
    responding,
    canAnswer,
    canSubmit: canAnswer && answers !== null,
    setIndex,
    select: (option: string) => {
      void Haptics.selectionAsync().catch(() => {});
      setUserInputDraftOption(draftKey, question, option);
      setIndex(
        no3yQuestionAfterSelect({
          index,
          count: questions.length,
          multiSelect: question.multiSelect === true,
        }),
      );
    },
    type: (text: string) => setUserInputDraftCustomAnswer(draftKey, question, text),
    submit: async () => {
      if (!canAnswer || answers === null) return;
      const sent = await run(
        () =>
          respond({
            environmentId: thread.environmentId,
            input: { threadId: thread.id, requestId, answers },
          }),
        "Could not send your answer",
      );
      if (!sent) return;
      noteAnswer(host, thread, requestId, givenQuestionAnswers(questions, answers));
      settled();
    },
    dismiss: async () => {
      const sent = await run(
        () =>
          dismissInput({
            environmentId: thread.environmentId,
            input: { threadId: thread.id, requestId },
          }),
        "Could not dismiss the question",
      );
      if (sent) settled();
    },
  };
}

/** The thread's open approval `requestId`, decided from here; null once it has none, or while it
    loads. */
export function useNo3yChildApproval(
  host: No3yFeedHost,
  thread: EnvironmentThreadShell,
  requestId: RuntimeRequestId,
  onSettled: () => void,
) {
  const requests = useAtomValue(environmentThreadDetails.pendingRequestsAtom(refOf(thread)));
  const canOperate = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToApproval, { reportFailure: false });
  const { responding, run } = useOneResponse();
  const approval = pendingRequestFor(requests?.approvals ?? [], requestId);
  if (approval === undefined) return null;
  return {
    approval,
    canOperate,
    responding,
    decide: async (decision: ProviderApprovalDecision) => {
      if (!canOperate) return;
      const sent = await run(
        () =>
          respond({
            environmentId: thread.environmentId,
            input: { threadId: thread.id, requestId, decision },
          }),
        "Could not send your decision",
      );
      if (!sent) return;
      noteAnswer(host, thread, requestId, [givenApprovalAnswer(approval, decision)]);
      onSettled();
    },
  };
}
