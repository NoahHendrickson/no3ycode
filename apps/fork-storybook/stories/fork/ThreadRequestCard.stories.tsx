import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId, ProviderDriverKind, RuntimeRequestId, ThreadId } from "@t3tools/contracts";
import { type ComponentProps, type ReactNode, useState } from "react";

import { ComposerBannerStack } from "~/components/chat/ComposerBannerStack";
import { ComposerPendingUserInputPanel } from "~/components/chat/ComposerPendingUserInputPanel";
import { PullRequestRowChip, pullRequestLookOf } from "~/custom/ComposerPullRequestChip";
import { forkApprovalNoticeItem } from "~/custom/forkApprovalNotice";
import {
  ForkAnsweredRequestCardView,
  ForkMergeCardLineView,
  ForkMergeCardView,
  ForkMergeRequestChipView,
  ForkNeedsYouRequestView,
  ForkNeedsYouToggleView,
  ForkThreadApprovalCardView,
  ForkThreadHookRowView,
  ForkThreadOpenButton,
  ForkThreadQuestionCardView,
  ForkThreadRowMark,
  ForkThreadTypedAnswer,
  HookedCard,
} from "~/custom/threadLaunchCards/threadCardViews";
import type { PendingApproval, PendingUserInput } from "~/session-logic";

import { Row, Stack } from "../Specimen.tsx";

const environmentId = EnvironmentId.make("story");
const noop = () => {};
const CREATED_AT = "2026-11-28T09:00:00.000Z";

const QUESTION: PendingUserInput = {
  requestId: RuntimeRequestId.make("thread-question"),
  createdAt: CREATED_AT,
  responseCapability: "live",
  dismissible: false,
  questions: [
    {
      id: "tone",
      header: "Tone",
      question: "Which tone should the onboarding copy take?",
      multiSelect: false,
      options: [
        { label: "Warm", description: "Friendly, a little playful." },
        { label: "Plain", description: "Short and direct." },
      ],
    },
  ],
};

const APPROVAL: PendingApproval = {
  requestId: RuntimeRequestId.make("thread-approval"),
  requestKind: "command",
  createdAt: CREATED_AT,
  detail: "pnpm up --latest --filter web",
  responseCapability: "live",
};

/** The thread's row, its arm turned down onto the card. */
function ThreadRow(props: { readonly title: string; readonly waiting: boolean }) {
  const status = props.waiting
    ? ({ label: "Needs input", tone: "input", mark: "dot" } as const)
    : ({ label: "Working", mark: "working" } as const);
  return (
    <ForkThreadHookRowView
      kind="request"
      arm="down"
      mark={
        <ForkThreadRowMark
          provider={{
            environmentId,
            instanceId: "claudeAgent",
            driver: ProviderDriverKind.make("claudeAgent"),
          }}
          status={status}
          seed={props.title}
        />
      }
      title={props.title}
      statusLabel={status.label}
      error={null}
      chips={[]}
      onOpenPullRequest={(event) => event.preventDefault()}
      activity={null}
      onOpenThread={noop}
    />
  );
}

type QuestionAnswers = ComponentProps<typeof ComposerPendingUserInputPanel>["answers"];

/** The thread's question, answered here: its options, a typed answer, Submit and Open thread. */
function LiveQuestion(props: { readonly inStack?: boolean }) {
  const [answers, setAnswers] = useState<QuestionAnswers>({});
  return (
    <ForkThreadQuestionCardView
      inStack={props.inStack}
      pendingUserInputs={[QUESTION]}
      cwd={undefined}
      threadRef={{ environmentId, threadId: ThreadId.make("story-copy") }}
      respondingRequestIds={[]}
      answers={answers}
      questionIndex={0}
      onToggleOption={(questionId, value) =>
        setAnswers({ ...answers, [questionId]: { selectedOptionValues: [value] } })
      }
      onAdvance={noop}
      onPrevious={noop}
      onDismiss={noop}
      afterOptions={
        <ForkThreadTypedAnswer
          disabled={false}
          value={answers.tone?.customAnswer ?? ""}
          onChange={(customAnswer) =>
            setAnswers({ ...answers, tone: { selectedOptionValues: [], customAnswer } })
          }
          onSubmit={noop}
        />
      }
      afterActions={<ForkThreadOpenButton onClick={noop} />}
    />
  );
}

function Mark(props: { readonly seed: string; readonly waiting: boolean }) {
  return (
    <ForkThreadRowMark
      provider={{
        environmentId,
        instanceId: "claudeAgent",
        driver: ProviderDriverKind.make("claudeAgent"),
      }}
      status={
        props.waiting
          ? { label: "Needs input", tone: "input", mark: "dot" }
          : { label: "Waiting", mark: "monitoring" }
      }
      seed={props.seed}
    />
  );
}

function AskLine(props: {
  readonly title: string;
  readonly request: "question" | "approval";
  readonly waited: string;
  readonly open: boolean;
}) {
  return (
    <ForkMergeCardLineView
      mark={<Mark seed={props.title} waiting />}
      chip={null}
      title={props.title}
      stage=""
      note={props.waited}
      action={<ForkNeedsYouToggleView request={props.request} open={props.open} onClick={noop} />}
      tone="now"
      onOpenThread={noop}
      stacked
    />
  );
}

/** Two or more asks, or asks and ready PRs, at once: one card holds them, oldest ask first and
    open under its line, then each ready PR with its Merge PR. */
function NeedsYouCard() {
  return (
    <ForkMergeCardView
      kind="needs-you"
      title="3 need you"
      aside={null}
      lines={
        <>
          <AskLine title="Write the onboarding copy" request="question" waited="4h" open />
          <ForkNeedsYouRequestView request="question">
            <LiveQuestion inStack />
          </ForkNeedsYouRequestView>
          <AskLine title="Bump the web dependencies" request="approval" waited="25m" open={false} />
          <ForkMergeCardLineView
            mark={<Mark seed="Project icons from favicons" waiting={false} />}
            chip={
              <PullRequestRowChip
                number={659}
                prTitle="Project icons from favicons"
                {...pullRequestLookOf({ state: "open", isDraft: false, checksState: "passing" })}
                onClick={noop}
              />
            }
            title="Project icons from favicons"
            stage="Ready"
            action={<ForkMergeRequestChipView sent={false} disabled={false} onClick={noop} />}
            tone="later"
            onOpenThread={noop}
            stacked
          />
        </>
      }
    />
  );
}

function Frame(props: { readonly children: ReactNode }) {
  return <div className="w-xl max-w-full">{props.children}</div>;
}

/** The thread's row over a request card, as a sprint conversation draws one. */
function RequestCard(props: {
  readonly kind: "question" | "approval";
  readonly title: string;
  readonly waiting: boolean;
  readonly children: ReactNode;
}) {
  return (
    <Frame>
      <HookedCard
        data-fork-thread-request-card={props.kind}
        row={<ThreadRow title={props.title} waiting={props.waiting} />}
      >
        {props.children}
      </HookedCard>
    </Frame>
  );
}

const meta = {
  title: "Fork/Thread request card",
  component: RequestCard,
  tags: ["autodocs"],
  parameters: { surface: "timeline" },
} satisfies Meta<typeof RequestCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A started thread's question or approval, answered from the sprint's conversation: the thread's
    row heads the card with its arm turned down. When two or more things wait on the owner at once,
    one "needs you" card holds them. Once settled, the card keeps each question and its answer. */
export const States: Story = {
  args: { kind: "question", title: "Write the onboarding copy", waiting: true, children: null },
  render: () => (
    <Stack gap={8}>
      <Row label="Question">
        <RequestCard kind="question" title="Write the onboarding copy" waiting>
          <LiveQuestion />
        </RequestCard>
      </Row>
      <Row label="Approval">
        <RequestCard kind="approval" title="Bump the web dependencies" waiting>
          <ForkThreadApprovalCardView>
            <ComposerBannerStack
              items={[
                forkApprovalNoticeItem({
                  approval: APPROVAL,
                  pendingCount: 1,
                  disabled: false,
                  isResponding: false,
                  onRespondToApproval: async () => {},
                }),
              ]}
            />
          </ForkThreadApprovalCardView>
        </RequestCard>
      </Row>
      <Row label="Needs you">
        <Frame>
          <NeedsYouCard />
        </Frame>
      </Row>
      <Row label="Answered">
        <RequestCard kind="question" title="Write the onboarding copy" waiting={false}>
          <ForkAnsweredRequestCardView
            answers={[{ question: "Which tone should the onboarding copy take?", answer: "Warm" }]}
          />
        </RequestCard>
      </Row>
    </Stack>
  ),
};
