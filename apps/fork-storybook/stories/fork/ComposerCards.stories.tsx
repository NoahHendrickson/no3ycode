import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  EnvironmentId,
  MessageId,
  RunId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ConversationMessage,
  OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { type ComponentProps, type ReactNode, useState } from "react";

import { ComposerBanner } from "~/components/chat/ComposerBanner";
import { ComposerBannerStack } from "~/components/chat/ComposerBannerStack";
import { ComposerPendingUserInputPanel } from "~/components/chat/ComposerPendingUserInputPanel";
import { branchMismatchBannerItem } from "~/components/chat/ThreadActivityBanners";
import { useUsageLimitRecoveryBannerItem } from "~/components/chat/UsageLimitRecoveryBanner";
import { ComposerQueuedChip } from "~/custom/ComposerQueuedChip";
import { ForkApprovalCard } from "~/custom/ForkApprovalCard";
import { ForkQueuedRunsBanner } from "~/custom/ForkQueuedRunsBanner";
import { ComposerQuestionChip } from "~/custom/minimizedQuestion";
import { useResumeCompactionBanner } from "~/custom/useResumeCompactionBanner";
import { useThreadStateBanners } from "~/custom/useThreadStateBanners";
import { AppAtomRegistryProvider, appAtomRegistry } from "~/rpc/atomRegistry";
import type { PendingApproval, PendingUserInput } from "~/session-logic";
import { environmentThreadDetails } from "~/state/threads";
import { makeThreadProjectionFixture } from "~/test-fixtures";

import { Stack } from "../Specimen.tsx";
import { StoryComposer } from "../StoryComposer.tsx";

// Every card mounts where ChatComposer mounts it: ComposerShell's banner dock, in the overlay and
// form the thread composer sits in, so the theme sheets reach it as they do in the app.

const environmentId = EnvironmentId.make("story");
const threadId = ThreadId.make("thread-story");
const threadRef = { environmentId, threadId };
const noop = () => {};
const respond = async () => {};
const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

/** The composer with `banners` in its dock, at the chat column's width. */
function Composer(props: { banners?: ReactNode; statusChips?: ReactNode }) {
  return (
    <div className="w-[736px] max-w-full">
      <StoryComposer
        prompt="Ask anything"
        banners={props.banners}
        statusChips={props.statusChips}
      />
    </div>
  );
}

/** ChatComposer's notice stack: each item its own attached card, joined to the next. */
const RUN = RunId.make("run-story");

/** Upstream keeps the item builder private, so the story goes through its hook. */
function UsageLimitStack({
  errorCode = null,
  scheduled = false,
}: {
  readonly errorCode?: string | null;
  readonly scheduled?: boolean;
}) {
  const [resetAt] = useState(() => minutesFromNow(95));
  const [stoppedAt] = useState(() => new Date().toISOString());
  const item = useUsageLimitRecoveryBannerItem({
    runId: RUN,
    errorCode,
    isRetry: false,
    resetAt,
    stoppedAt,
    settled: false,
    requestPending: false,
    snoozedUntil: null,
    recovery: scheduled ? { runId: RUN, resetAt, autoResume: true } : null,
    timestampFormat: "locale",
    onChange: respond,
  });
  return <ComposerBannerStack items={item === null ? [] : [item]} />;
}

const BRANCH_MISMATCH = branchMismatchBannerItem({
  mismatchKey: "story",
  mismatch: { threadBranch: "t3/composer-banner-cards", currentBranch: "custom" },
  restoreDisabled: false,
  restoring: false,
  onRestore: noop,
  onDismiss: noop,
});

/** The settled, snoozed and woke cards come from the hook ChatView calls. */
function ThreadStateNotice({ state }: { state: "settled" | "snoozed" | "woke" }) {
  const { woke, parked } = useThreadStateBanners({
    threadId,
    settled: state === "settled",
    snoozed: state === "snoozed",
    wokeVisible: state === "woke",
    canOperateThread: true,
    isUnsnoozing: false,
    isUnsettling: false,
    onUnsnooze: noop,
    onUnsettle: noop,
    onAcknowledgeWoke: noop,
  });
  const item = woke ?? parked;
  return <Composer banners={item ? <ComposerBannerStack items={[item]} /> : null} />;
}

const compactRef = { current: { compactContext: noop } };

/** A stale, large Claude thread offers Compact; the hook decides when, as ChatView's does. */
function ResumeCompactionNotice({
  compactDisabledReason,
}: {
  compactDisabledReason: string | null;
}) {
  const [now] = useState(() => new Date());
  const item = useResumeCompactionBanner({
    threadId: `${threadId}:${compactDisabledReason ?? "enabled"}`,
    contextWindow: {
      usedTokens: 412_000,
      updatedAt: new Date(now.getTime() - 3 * 60 * 60_000).toISOString(),
    },
    dismissed: false,
    hidden: false,
    provider: "claudeAgent",
    compactDisabledReason,
    composerRef: compactRef,
  });
  return <Composer banners={item ? <ComposerBannerStack items={[item]} /> : null} />;
}

const APPROVALS = {
  command: {
    requestId: RuntimeRequestId.make("approval-command"),
    requestKind: "command",
    createdAt: new Date().toISOString(),
    detail: "vp run typecheck --filter @t3tools/web",
    responseCapability: "live",
  },
  script: {
    requestId: RuntimeRequestId.make("approval-script"),
    requestKind: "command",
    createdAt: new Date().toISOString(),
    detail: Array.from(
      { length: 16 },
      (_, index) => `vp test run src/part-${index + 1} | tail -1`,
    ).join("\n"),
    reason: "Claude Code can't be sure it read this command the way the shell will.",
    fullAccessOverride: "provider_check",
    options: [
      { decision: "decline", label: "Decline" },
      { decision: "accept", label: "Approve" },
    ],
    responseCapability: "live",
  },
  fileChange: {
    requestId: RuntimeRequestId.make("approval-file-change"),
    requestKind: "file-change",
    createdAt: new Date().toISOString(),
    detail: "apps/web/src/theme.custom.thread-composer.css",
    reason: "Rounds the banner cards to the composer's 12px corners.",
    responseCapability: "live",
  },
  app: {
    requestId: RuntimeRequestId.make("approval-app"),
    requestKind: "mcp-elicitation",
    createdAt: new Date().toISOString(),
    appName: "Figma",
    detail: "Read the frames on the Composer page of the Basic UI kit.",
    fullAccessOverride: "ask_rule",
    responseCapability: "live",
  },
  gone: {
    requestId: RuntimeRequestId.make("approval-gone"),
    requestKind: "command",
    createdAt: new Date().toISOString(),
    detail: "git push origin t3/composer-banner-cards",
    responseCapability: "not_resumable",
  },
} satisfies Record<string, PendingApproval>;

/** The card in ChatComposer's top drawer. */
function ApprovalCard(props: {
  approval: PendingApproval;
  pendingCount?: number;
  isResponding?: boolean;
}) {
  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root data-chat-composer-top-drawer="true" variant="info">
        <ForkApprovalCard
          environmentId={environmentId}
          approval={props.approval}
          pendingCount={props.pendingCount ?? 1}
          disabled={false}
          isResponding={props.isResponding ?? false}
          onRespondToApproval={respond}
        />
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}

const QUESTION_SINGLE: PendingUserInput = {
  requestId: RuntimeRequestId.make("question-single"),
  createdAt: new Date().toISOString(),
  responseCapability: "live",
  dismissible: false,
  questions: [
    {
      id: "radius",
      header: "Radius",
      question: "Which corner radius should the banner cards use under **Flat Glass**?",
      multiSelect: false,
      options: [
        { label: "12px", description: "Match the prompt surface's corners." },
        { label: "16px", description: "Keep upstream's 16px corners." },
        { label: "8px", description: "Match the vessel's old corners." },
      ],
    },
  ],
};

const QUESTION_MULTI: PendingUserInput = {
  requestId: RuntimeRequestId.make("question-multi"),
  createdAt: new Date().toISOString(),
  responseCapability: "live",
  dismissible: true,
  questions: [
    {
      id: "themes",
      header: "Themes",
      question: "Which themes should the refactor cover?",
      multiSelect: true,
      options: [
        { label: "Flat Glass", description: "The primary theme." },
        { label: "Basic", description: "Every tone." },
        { label: "Inlet", description: "Every colour." },
      ],
    },
    {
      id: "ship",
      header: "Ship",
      question: "Ship it as one PR?",
      multiSelect: false,
      options: [
        { label: "Yes", description: "One PR for every card." },
        { label: "No", description: "One PR per card." },
      ],
    },
  ],
};

type Answers = ComponentProps<typeof ComposerPendingUserInputPanel>["answers"];

/** The card in ChatComposer's top drawer, answering and paging locally. */
function Question(props: {
  prompt: PendingUserInput;
  initialAnswers?: Answers;
  initialIndex?: number;
  isResponding?: boolean;
  disabled?: boolean;
  onMinimize?: () => void;
}) {
  const [answers, setAnswers] = useState<Answers>(props.initialAnswers ?? {});
  const [index, setIndex] = useState(props.initialIndex ?? 0);
  const toggle = (questionId: string, value: string) => {
    const question = props.prompt.questions.find((candidate) => candidate.id === questionId);
    const selected = answers[questionId]?.selectedOptionValues ?? [];
    const next = question?.multiSelect
      ? selected.includes(value)
        ? selected.filter((candidate) => candidate !== value)
        : [...selected, value]
      : [value];
    setAnswers({ ...answers, [questionId]: { selectedOptionValues: next } });
  };
  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root data-chat-composer-top-drawer="true" variant="info">
        <ComposerPendingUserInputPanel
          pendingUserInputs={[props.prompt]}
          cwd={undefined}
          threadRef={threadRef}
          disabled={props.disabled ?? false}
          respondingRequestIds={props.isResponding ? [props.prompt.requestId] : []}
          answers={answers}
          questionIndex={index}
          onToggleOption={toggle}
          onAdvance={() => setIndex(Math.min(index + 1, props.prompt.questions.length - 1))}
          onPrevious={() => setIndex(Math.max(index - 1, 0))}
          onDismiss={noop}
          onMinimize={props.onMinimize ?? noop}
        />
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}

function MinimizableQuestion() {
  const [minimized, setMinimized] = useState(false);
  return (
    <Composer
      banners={
        minimized ? null : (
          <Question prompt={QUESTION_SINGLE} onMinimize={() => setMinimized(true)} />
        )
      }
      statusChips={
        minimized ? (
          <ComposerQuestionChip focusDefault={false} onOpen={() => setMinimized(false)} />
        ) : null
      }
    />
  );
}

const queuedThreadId = ThreadId.make("thread-story-queue");
const QUEUED_TEXTS = [
  "Then run the Storybook pass in all three themes and screenshot each card.",
  "After that, diff the computed styles of every banner card before and after the CSS refactor, including the pseudo-elements that paint the surface and the seam, and list anything that moved.",
  "Open the PR when it's green.",
];

/** A thread with three queued runs and nothing running, so each row offers Send now. */
function queuedProjection() {
  const base = makeThreadProjectionFixture();
  const at = base.thread.createdAt;
  const providerInstanceId = ProviderInstanceId.make("claudeAgent");
  const runs = QUEUED_TEXTS.map((_, index): OrchestrationV2Run => ({
    id: RunId.make(`run-queued-${index + 1}`),
    threadId: queuedThreadId,
    ordinal: index + 1,
    providerInstanceId,
    modelSelection: { instanceId: providerInstanceId, model: "claude-opus-5-5" },
    providerThreadId: null,
    userMessageId: MessageId.make(`message-queued-${index + 1}`),
    rootNodeId: null,
    activeAttemptId: null,
    status: "queued",
    queuePosition: index + 1,
    requestedAt: at,
    startedAt: null,
    completedAt: null,
    checkpointId: null,
    contextHandoffId: null,
  }));
  const messages = QUEUED_TEXTS.map((text, index): OrchestrationV2ConversationMessage => ({
    id: MessageId.make(`message-queued-${index + 1}`),
    threadId: queuedThreadId,
    runId: RunId.make(`run-queued-${index + 1}`),
    nodeId: null,
    role: "user",
    text,
    attachments: [],
    streaming: false,
    createdBy: "user",
    creationSource: "web",
    createdAt: at,
    updatedAt: at,
  }));
  return {
    ...base,
    thread: { ...base.thread, id: queuedThreadId, title: "Composer cards" },
    runs,
    messages,
  };
}

let queueSeeded = false;

/** The card reads the thread from the atom registry; this seeds it once, without a server. */
function seedQueue() {
  if (queueSeeded) return;
  queueSeeded = true;
  const atom = environmentThreadDetails.threadAtom({ environmentId, threadId: queuedThreadId });
  appAtomRegistry
    .ensureNode(atom)
    .setInitialValue({ environmentId, projection: queuedProjection() });
  appAtomRegistry.mount(atom);
}

const STEER_SHORTCUT = {
  key: "enter",
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  modKey: true,
};

function QueuedRuns({ editing = false }: { editing?: boolean }) {
  seedQueue();
  const [expanded, setExpanded] = useState(true);
  const card = (
    <AppAtomRegistryProvider>
      <ForkQueuedRunsBanner
        canOperateThread
        environmentId={environmentId}
        threadId={queuedThreadId}
        optimisticMessages={[]}
        editingRunId={editing ? RunId.make("run-queued-3") : null}
        editBlockedReason={null}
        onEditQueuedRun={noop}
        onCancelEdit={noop}
        onOpenThread={noop}
        expanded={expanded}
        onExpandedChange={setExpanded}
        steerShortcut={STEER_SHORTCUT}
        editShortcutLabel="↑"
      />
    </AppAtomRegistryProvider>
  );
  return (
    <Composer
      banners={card}
      statusChips={
        expanded ? null : (
          <ComposerQueuedChip count={QUEUED_TEXTS.length} onExpand={() => setExpanded(true)} />
        )
      }
    />
  );
}

const meta = {
  title: "Fork/Composer cards",
  component: Composer,
  tags: ["autodocs"],
  // The question's markdown reads the router.
  parameters: { surface: "composer", router: true, controls: { disable: true } },
} satisfies Meta<typeof Composer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Notice cards: a title, an optional line under it, and their actions, in ChatComposer's stack.
    The usage limit card schedules a resume; ChatGPT's limit adds OpenAI's own action. */
export const NoticeCards: Story = {
  name: "Notices",
  render: () => (
    <Stack gap={4}>
      <Composer banners={<UsageLimitStack />} />
      <Composer banners={<UsageLimitStack scheduled />} />
      <Composer
        banners={<UsageLimitStack errorCode="subscription_sharing_usage_limit_exceeded" />}
      />
      <Composer banners={<ComposerBannerStack items={[BRANCH_MISMATCH]} />} />
      <ResumeCompactionNotice compactDisabledReason={null} />
      <ResumeCompactionNotice compactDisabledReason="The thread is running" />
    </Stack>
  ),
};

/** The thread's state as a card: settled and snoozed offer the way back; a woken thread says so
    until it is dismissed or sent to. */
export const ThreadState: Story = {
  name: "Thread state",
  render: () => (
    <Stack gap={4}>
      <ThreadStateNotice state="settled" />
      <ThreadStateNotice state="snoozed" />
      <ThreadStateNotice state="woke" />
    </Stack>
  ),
};

/** A pending approval is a question card: what it asks, why, the command (a long one scrolls),
    then Approve first. Several pending count 1/n; an app request names the app; full access can
    explain why it still asks; a request whose provider process is gone cannot be answered. */
export const Approval: Story = {
  render: () => (
    <Stack gap={4}>
      <Composer banners={<ApprovalCard approval={APPROVALS.command} />} />
      <Composer banners={<ApprovalCard approval={APPROVALS.script} />} />
      <Composer banners={<ApprovalCard approval={APPROVALS.fileChange} pendingCount={3} />} />
      <Composer banners={<ApprovalCard approval={APPROVALS.app} />} />
      <Composer banners={<ApprovalCard approval={APPROVALS.gone} />} />
      <Composer banners={<ApprovalCard approval={APPROVALS.command} isResponding />} />
    </Stack>
  ),
};

/** The question card: the question heads it, then its options, then Submit (or Next and
    Previous across several). Picking an option never submits. Its chevron minimizes it into the
    Answer question chip above the composer, which opens it again. */
export const QuestionCard: Story = {
  name: "Question",
  render: () => (
    <Stack gap={4}>
      <MinimizableQuestion />
      <Composer statusChips={<ComposerQuestionChip focusDefault={false} onOpen={noop} />} />
      <Composer
        banners={
          <Question
            prompt={QUESTION_SINGLE}
            initialAnswers={{ radius: { selectedOptionValues: ["12px"] } }}
          />
        }
      />
      <Composer
        banners={
          <Question
            prompt={QUESTION_MULTI}
            initialAnswers={{
              themes: { selectedOptionValues: ["Flat Glass", "Inlet"] },
              ship: { selectedOptionValues: ["Yes"] },
            }}
            initialIndex={1}
          />
        }
      />
      <Composer banners={<Question prompt={QUESTION_SINGLE} disabled />} />
    </Stack>
  ),
};

/** Queued messages: the card lists them with steer, edit, stash and remove, and the grip
    reorders them. Its header folds it into the Queued chip above the composer, which opens it
    again. The second shows the last message being edited in the composer. */
export const Queued: Story = {
  render: () => (
    <Stack gap={4}>
      <QueuedRuns />
      <QueuedRuns editing />
      <Composer statusChips={<ComposerQueuedChip count={3} onExpand={noop} />} />
    </Stack>
  ),
};

/** Cards stack in ChatComposer's order, each joined to the next, the last to the composer: the
    notices (machine first), then the approval, the queue and the question. */
export const Stacked: Story = {
  render: () => {
    seedQueue();
    return (
      <Composer
        banners={
          <>
            <UsageLimitStack />
            <ApprovalCard approval={APPROVALS.command} pendingCount={2} />
            <AppAtomRegistryProvider>
              <ForkQueuedRunsBanner
                canOperateThread
                environmentId={environmentId}
                threadId={queuedThreadId}
                optimisticMessages={[]}
                editingRunId={null}
                editBlockedReason={null}
                onEditQueuedRun={noop}
                onCancelEdit={noop}
                onOpenThread={noop}
                expanded
                onExpandedChange={noop}
              />
            </AppAtomRegistryProvider>
            <Question prompt={QUESTION_SINGLE} />
          </>
        }
      />
    );
  },
};
