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
import { SPRINT_ANSWERS_FILE, sprintAnswersFor } from "@t3tools/client-runtime/fork-sprint-threads";
import { buildPendingUserInputAnswers } from "@t3tools/client-runtime/state/pending-user-input";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  questionAnswerModel,
  seedUserInputDraftAnswers,
  userInputDraftKey,
} from "@t3tools/client-runtime/state/thread-requests";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import type { ProviderApprovalDecision } from "@t3tools/contracts/providerPolicy";
import type { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as Haptics from "expo-haptics";
import { useState } from "react";

import * as Dialog from "../src/components/ui/Dialog";
import { useMessages } from "gt-react-native";
import { scopedThreadKey } from "../src/lib/scopedEntities";
import { appAtomRegistry } from "../src/state/atom-registry";
import { projectEnvironment } from "../src/state/projects";
import {
  questionAttachmentDraftKey,
  questionAttachmentPreparationAtom,
} from "../src/state/question-attachments";
import { useEnvironmentScope } from "../src/state/session";
import {
  environmentThreadDetails,
  environmentThreadShells,
  threadEnvironment,
} from "../src/state/threads";
import { useAtomCommand } from "../src/state/use-atom-command";
import { composerDraftsAtom } from "../src/state/use-composer-drafts";
import {
  collectAnsweredRequestDrafts,
  selectUserInputOption,
  setUserInputDraftCustomAnswer,
  userInputDraftsByRequestKeyAtom,
} from "../src/state/use-selected-thread-requests";
import type { No3yAnswering } from "./no3yAnsweringHold";
import { no3yQuestionAfterSelect } from "./no3yQuestionPaging";
import type { No3yFeedHost } from "./no3yTimelineCards";

const { requestStatusAtom, requestAskedAtAtom, answersAtom } = createForkChildRequestAtoms(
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

/** When the thread's open request `requestId` was asked (ISO), or null while that loads. */
export function useNo3yRequestAskedAt(
  thread: EnvironmentThreadShell,
  requestId: RuntimeRequestId,
): string | null {
  return useAtomValue(
    requestAskedAtAtom(refOf(thread), requestId, thread.source.pendingRuntimeRequest),
  );
}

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
  void noteForkSprintAnswer(
    { registry: appAtomRegistry, projects: projectEnvironment },
    { environmentId: host.environmentId, cwd },
    { threadTitle: thread.title, reportKey: `${thread.id}:${requestId}`, answers },
  );
}

/** A card's request: what it answers, in which feed, and the hold it keeps there. */
export interface No3yRequestProps {
  readonly host: No3yFeedHost;
  readonly answering: No3yAnswering;
  readonly thread: EnvironmentThreadShell;
  readonly requestId: RuntimeRequestId;
  /** Under its line in the "needs you" card, so it draws no card of its own. */
  readonly inStack?: boolean;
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
  const logCwd = host.kind === "sprint" ? cwd : null;
  const log = useAtomValue(
    logCwd === null
      ? NO_LOG
      : projectEnvironment.readFile({
          environmentId: host.environmentId,
          input: { cwd: logCwd, relativePath: SPRINT_ANSWERS_FILE, allowMissing: true },
        }),
  );
  const file = AsyncResult.getOrElse(log, () => null);
  const loaded = logCwd === null || file !== null || AsyncResult.isFailure(log);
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
  const m = useMessages();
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

/** Whether the thread's answer to `questions` has files, or some still on their way into it. */
function useHasAttachments(
  thread: EnvironmentThreadShell,
  requestId: RuntimeRequestId,
  questions: ReadonlyArray<{ readonly id: string }>,
): boolean {
  const keys = questions.map(({ id }) =>
    questionAttachmentDraftKey(thread.environmentId, thread.id, requestId, id),
  );
  const preparing = useAtomValue(questionAttachmentPreparationAtom, (counts) =>
    keys.some((key) => (counts[key] ?? 0) > 0),
  );
  const added = useAtomValue(composerDraftsAtom, (drafts) =>
    keys.some((key) => (drafts[key]?.attachments.length ?? 0) > 0),
  );
  return preparing || added;
}

// Which of a request's questions is on show, kept while its card is off screen.
const questionIndexAtom = Atom.make<Readonly<Record<string, number>>>({}).pipe(
  Atom.keepAlive,
  Atom.withLabel("no3y-child-question-index"),
);

/** The thread's open question `requestId`, answered from here; null once it has none, or while it
    loads. The hold is told of each answer and dismissal. */
export function useNo3yChildQuestion({ host, thread, requestId, answering }: No3yRequestProps) {
  const requests = useAtomValue(environmentThreadDetails.pendingRequestsAtom(refOf(thread)));
  const canOperate = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToUserInput, { reportFailure: false });
  const dismissInput = useAtomCommand(threadEnvironment.dismissUserInput, { reportFailure: false });
  const { responding, run } = useOneResponse();
  const m = useMessages();
  const draftKey = userInputDraftKey(thread.environmentId, thread.id, requestId);
  const stored = useAtomValue(userInputDraftsByRequestKeyAtom, (drafts) => drafts[draftKey]);
  const savedIndex = useAtomValue(questionIndexAtom, (indexes) => indexes[draftKey] ?? 0);
  const input = pendingRequestFor(requests?.userInputs ?? [], requestId);
  const questions = input?.questions ?? [];
  const hasAttachments = useHasAttachments(thread, requestId, questions);
  if (input === undefined) return null;
  const index = Math.min(savedIndex, Math.max(0, questions.length - 1));
  const question = questions[index];
  if (question === undefined) return null;
  const drafts = seedUserInputDraftAnswers(questions, stored ?? {});
  const answers = buildPendingUserInputAnswers(questions, drafts);
  const canAnswer = canOperate && input.responseCapability !== "not_resumable" && !responding;
  const setIndex = (next: number) =>
    appAtomRegistry.update(questionIndexAtom, (indexes) => ({ ...indexes, [draftKey]: next }));
  const collectDrafts = () =>
    collectAnsweredRequestDrafts(thread.environmentId, thread.id, requestId);
  return {
    question,
    index,
    count: questions.length,
    draft: drafts[question.id],
    /** Its provider is gone, so nobody can answer it. */
    stale: input.responseCapability === "not_resumable",
    dismissible: input.dismissible === true && canOperate,
    responding,
    canOperate,
    canAnswer,
    // Attachments can be the whole answer, and submitting says where to send them from.
    canSubmit: canAnswer && (answers !== null || hasAttachments),
    setIndex,
    select: (option: string) => {
      void Haptics.selectionAsync().catch(() => {});
      if (!selectUserInputOption(thread, requestId, question, option, m)) return;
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
      if (!canAnswer) return;
      if (hasAttachments) {
        Dialog.alert("This answer has attachments", "Open the thread to send it with them.");
        return;
      }
      if (answers === null) return;
      const answered = answering.sending();
      const pick =
        appAtomRegistry.get(composerDraftsAtom)[scopedThreadKey(thread.environmentId, thread.id)]
          ?.modelSelection;
      const sent = await run(
        () =>
          respond({
            environmentId: thread.environmentId,
            input: {
              threadId: thread.id,
              requestId,
              answers,
              ...questionAnswerModel(input, thread.modelSelection, pick),
            },
          }),
        "Could not send your answer",
      );
      if (!sent) return;
      noteAnswer(host, thread, requestId, givenQuestionAnswers(questions, answers));
      collectDrafts();
      answered();
    },
    dismiss: async () => {
      const answered = answering.sending();
      const sent = await run(
        () =>
          dismissInput({
            environmentId: thread.environmentId,
            input: { threadId: thread.id, requestId },
          }),
        "Could not dismiss the question",
      );
      // Its drafts stay: once the request resolves, a typed answer returns to the thread's composer.
      if (sent) answered();
    },
  };
}

/** The thread's open approval `requestId`, decided from here; null once it has none, or while it
    loads. */
export function useNo3yChildApproval({ host, thread, requestId, answering }: No3yRequestProps) {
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
      const answered = answering.sending();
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
      answered();
    },
  };
}
