import { useAtomValue } from "@effect/atom-react";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ChildThreadApproval } from "@t3tools/client-runtime/state/thread-requests";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useGT } from "gt-react";
import { useState } from "react";
import { InlineButton } from "~/components/ui/button";
import { ForkApprovalCard } from "~/custom/ForkApprovalCard";
import { FORK_QUESTION_CARD_SURFACE } from "~/custom/threadLaunchCards/cardSurface";
import { useEnvironmentScope } from "../../state/session";
import { childThreadApprovalsAtom, threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";

function ChildApproval({
  entry,
  onOpenThread,
}: {
  entry: ChildThreadApproval;
  onOpenThread: (threadId: ThreadId, environmentId?: EnvironmentId) => void;
}) {
  const canRespond = useEnvironmentScope(entry.thread.environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToApproval, { reportFailure: false });
  const gt = useGT();
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section
      aria-label={gt`Approval from ${{ title: entry.title }}`}
      className={`${FORK_QUESTION_CARD_SURFACE} shrink-0 bg-background`}
    >
      <ForkApprovalCard
        environmentId={entry.thread.environmentId}
        approval={entry.approval}
        source={
          <>
            From{" "}
            <InlineButton
              onClick={() => onOpenThread(entry.thread.threadId, entry.thread.environmentId)}
            >
              {entry.title}
            </InlineButton>
          </>
        }
        pendingCount={1}
        disabled={!canRespond}
        isResponding={responding}
        error={error}
        onRespondToApproval={async (requestId, decision) => {
          if (!canRespond || responding) return;
          setResponding(true);
          setError(null);
          const result = await respond({
            environmentId: entry.thread.environmentId,
            input: { threadId: entry.thread.threadId, requestId, decision },
          });
          if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
            const failure = squashAtomCommandFailure(result);
            setError(
              failure instanceof Error ? failure.message : gt`Failed to submit approval decision.`,
            );
          }
          setResponding(false);
          return result;
        }}
      />
    </section>
  );
}

export function ChildThreadApprovals({
  threadRef,
  onOpenThread,
}: {
  threadRef: ScopedThreadRef | null;
  onOpenThread: (threadId: ThreadId, environmentId?: EnvironmentId) => void;
}) {
  const approvals = useAtomValue(childThreadApprovalsAtom(threadRef));
  if (approvals.length === 0) return null;
  return (
    // Tall enough for one long command with its buttons. ChatView's column shrinks it when the
    // thread's own card needs the room, so its top never leaves the window.
    <div
      data-fork-child-approvals
      // oxlint-disable-next-line shadcn/no-arbitrary-values -- a window-based cap has no scale value
      className="mb-2 flex max-h-[min(30rem,60dvh)] min-h-24 flex-col gap-2 overflow-auto"
    >
      {approvals.map((entry) => (
        <ChildApproval
          key={JSON.stringify([
            entry.thread.environmentId,
            entry.thread.threadId,
            entry.approval.requestId,
          ])}
          entry={entry}
          onOpenThread={onOpenThread}
        />
      ))}
    </div>
  );
}
