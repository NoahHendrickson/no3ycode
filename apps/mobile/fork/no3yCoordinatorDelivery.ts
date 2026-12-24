/**
 * A coordinator's first send from the outbox — see `.fork/customizations.yaml#fork-coordinator-threads`.
 * Rules (they create the thread), tag, then the owner's task, each under its own command id so the
 * server replays the steps it took. A resend whose thread exists starts after the rules (web's
 * sendCoordinatorFirstTurn rulesSent); the tag is sent again, which changes nothing once it is set.
 */
import {
  coordinatorFirstSendTurns,
  type StartTurnCommand,
} from "@t3tools/client-runtime/fork-coordinator-threads";
import { CommandId, MessageId } from "@t3tools/contracts/baseSchemas";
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
    `threadExists`: the rules already made the task's thread. */
export function no3yFirstSend(
  message: QueuedThreadMessage,
  launch: StartTurnCommand,
  threadExists: boolean,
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
  return { prelude: threadExists ? [tag] : [rules, tag], send: turns.task };
}

/** Whether a queued coordinator whose thread exists resumes its steps instead of being handed
    back. Until the thread carries the tag, always: the task goes last, so it cannot have landed.
    Once it does, only a send a restart cut off (no launch record) that has not been edited since:
    the task may have landed, and the server would answer an edited one with the old turn. */
export function no3yCoordinatorResumes(
  message: QueuedThreadMessage,
  thread: { readonly source: { readonly tags?: ReadonlyArray<string> | undefined } },
  state: { readonly launchRecorded: boolean; readonly edited: boolean },
): boolean {
  if (message.coordinator !== true) return false;
  if (thread.source.tags?.includes(FORK_COORDINATOR_TAG) !== true) return true;
  return !state.launchRecorded && !state.edited;
}

/** The message whose arrival ends a new task's "preparing": a coordinator thread starts with its
    rules, and its task may never arrive (handed back to the thread when a later step fails). */
export function no3yCreationMessageId(message: QueuedThreadMessage): MessageId {
  return message.coordinator === true ? no3yCoordinatorRulesMessageId(message) : message.messageId;
}
