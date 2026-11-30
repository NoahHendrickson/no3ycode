/**
 * A coordinator's first send from the outbox — see `.fork/customizations.yaml#fork-coordinator-threads`.
 * Rules (they create the thread), tag, then the owner's task, each under its own command id so the
 * server replays the steps it took. A resend whose thread exists starts after the rules, and after
 * the tag once the thread carries it (web's sendCoordinatorFirstTurn rulesSent).
 */
import {
  coordinatorFirstSendTurns,
  type StartTurnCommand,
} from "@t3tools/client-runtime/fork-coordinator-threads";
import { CommandId, MessageId } from "@t3tools/contracts";
import { FORK_COORDINATOR_TAG } from "@t3tools/shared/forkBotTags";

import type { QueuedThreadMessage } from "../src/state/thread-outbox-model";

export type No3yFirstSendStep =
  | { readonly _tag: "turn"; readonly command: StartTurnCommand }
  | {
      readonly _tag: "tag";
      readonly command: {
        readonly environmentId: QueuedThreadMessage["environmentId"];
        readonly input: {
          readonly commandId: CommandId;
          readonly threadId: QueuedThreadMessage["threadId"];
          readonly tag: string;
          readonly tagged: true;
        };
      };
    };

/** The rules turn's message, the coordinator thread's first. */
export function no3yCoordinatorRulesMessageId(message: QueuedThreadMessage): MessageId {
  return MessageId.make(`${message.messageId}:coordinator-rules`);
}

/** The steps a queued new task sends before its own turn, and that turn; none for a plain task.
    `thread` is the task's thread when it already exists. */
export function no3yFirstSend(
  message: QueuedThreadMessage,
  launch: StartTurnCommand,
  thread?: { readonly source: { readonly tags?: ReadonlyArray<string> | undefined } },
): { readonly prelude: ReadonlyArray<No3yFirstSendStep>; readonly send: StartTurnCommand } {
  if (message.coordinator !== true) return { prelude: [], send: launch };
  const turns = coordinatorFirstSendTurns(launch, no3yCoordinatorRulesMessageId(message));
  const rules: No3yFirstSendStep = {
    _tag: "turn",
    command: {
      environmentId: turns.rules.environmentId,
      input: {
        ...turns.rules.input,
        commandId: CommandId.make(`${message.commandId}:coordinator-rules`),
      },
    },
  };
  const tag: No3yFirstSendStep = {
    _tag: "tag",
    command: {
      environmentId: message.environmentId,
      input: {
        commandId: CommandId.make(`${message.commandId}:coordinator-tag`),
        threadId: message.threadId,
        tag: FORK_COORDINATOR_TAG,
        tagged: true,
      },
    },
  };
  const prelude =
    thread === undefined
      ? [rules, tag]
      : thread.source.tags?.includes(FORK_COORDINATOR_TAG) === true
        ? []
        : [tag];
  return { prelude, send: turns.task };
}

/** Whether a queued coordinator whose thread exists resumes its steps instead of being handed back:
    until the thread carries the tag, and after that only when the launch record is gone (the app
    restarted). An edit made after a recorded launch is handed back, as a plain task's is. */
export function no3yCoordinatorResumes(
  message: QueuedThreadMessage,
  thread: { readonly source: { readonly tags?: ReadonlyArray<string> | undefined } } | undefined,
  launchRecorded: boolean,
): boolean {
  if (message.coordinator !== true) return false;
  return !launchRecorded || thread?.source.tags?.includes(FORK_COORDINATOR_TAG) !== true;
}

/** The message whose arrival ends a new task's "preparing": a coordinator thread starts with its
    rules, and its task may never arrive (handed back to the thread when a later step fails). */
export function no3yCreationMessageId(message: QueuedThreadMessage): MessageId {
  return message.coordinator === true ? no3yCoordinatorRulesMessageId(message) : message.messageId;
}
