import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId, RuntimeRequestId, ThreadId } from "@t3tools/contracts";
import { type ComponentProps, type ReactNode, useState } from "react";

import { ComposerBannerStack } from "~/components/chat/ComposerBannerStack";
import { ComposerPendingUserInputPanel } from "~/components/chat/ComposerPendingUserInputPanel";
import { forkApprovalNoticeItem } from "~/custom/forkApprovalNotice";
import { ForkThreadHookRowView } from "~/custom/threadLaunchCards/ForkThreadLaunchCards";
import {
  ForkAnsweredRequestCardView,
  ForkThreadOpenButton,
  ForkThreadQuestionCardView,
  ForkThreadRequestCardView,
  ForkThreadTypedAnswer,
} from "~/custom/threadLaunchCards/ForkThreadRequestCard";
import type { PendingApproval, PendingUserInput } from "~/session-logic";

import { threadRowMark } from "../fixtures/threadRowMark.tsx";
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
      mark={threadRowMark("claudeAgent", status, props.title)}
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
function LiveQuestion() {
  const [answers, setAnswers] = useState<QuestionAnswers>({});
  return (
    <ForkThreadQuestionCardView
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

function Frame(props: { readonly children: ReactNode }) {
  return <div className="w-xl max-w-full">{props.children}</div>;
}

const meta = {
  title: "Fork/Thread request card",
  component: ForkThreadRequestCardView,
  tags: ["autodocs"],
  parameters: { surface: "stage" },
} satisfies Meta<typeof ForkThreadRequestCardView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A started thread's question or approval, answered from the sprint's conversation: the thread's
    row heads the card with its arm turned down. Once settled, the card keeps each question and
    its answer. */
export const States: Story = {
  args: { kind: "question", row: null, children: null },
  render: () => (
    <Stack gap={8}>
      <Row label="Question">
        <Frame>
          <ForkThreadRequestCardView
            kind="question"
            row={<ThreadRow title="Write the onboarding copy" waiting />}
          >
            <LiveQuestion />
          </ForkThreadRequestCardView>
        </Frame>
      </Row>
      <Row label="Approval">
        <Frame>
          <ForkThreadRequestCardView
            kind="approval"
            row={<ThreadRow title="Bump the web dependencies" waiting />}
          >
            <ComposerBannerStack
              items={[
                forkApprovalNoticeItem({
                  approval: APPROVAL,
                  pendingCount: 1,
                  disabled: false,
                  isResponding: false,
                  onRespondToApproval: async () => {},
                  aside: true,
                }),
              ]}
            />
          </ForkThreadRequestCardView>
        </Frame>
      </Row>
      <Row label="Answered">
        <Frame>
          <ForkAnsweredRequestCardView
            kind="question"
            row={<ThreadRow title="Write the onboarding copy" waiting={false} />}
            answers={[{ question: "Which tone should the onboarding copy take?", answer: "Warm" }]}
          />
        </Frame>
      </Row>
    </Stack>
  ),
};
